# Déploiement sur le VPS

L'appli tourne sur le VPS dans Docker, derrière Caddy qui gère le HTTPS
(certificat Let's Encrypt automatique). Chaque CI verte sur `main` déclenche le
workflow **Deploy** : il construit l'image, la pousse sur GitHub Container
Registry (`ghcr.io/rustyrory/volleyball-manager`), puis se connecte en SSH au
VPS pour lancer `docker compose pull && docker compose up -d`.

```
navigateur ──HTTPS──▶ caddy (80/443) ──▶ web (Next.js, port 3000 interne)
```

Fichiers concernés :

| Fichier                        | Rôle                                                |
| ------------------------------ | --------------------------------------------------- |
| `Dockerfile`                   | Image Next.js en mode `standalone` (Node 22 Alpine) |
| `deploy/compose.yaml`          | Services `web` et `caddy` lancés sur le VPS         |
| `deploy/Caddyfile`             | Reverse proxy + HTTPS                               |
| `deploy/env.example`           | Modèle du fichier `.env` à créer sur le VPS         |
| `.github/workflows/deploy.yml` | Build, push sur GHCR et déploiement SSH             |

Les étapes 1 à 5 ne se font qu'une fois.

## 1. Vérifier que les ports 80 et 443 sont libres

Une autre appli (qw-app) tourne déjà sur le VPS. Caddy a besoin des ports 80
et 443 :

```bash
sudo ss -tlnp | grep -E ':(80|443)\b'
```

- **Rien ne sort** : parfait, passe à l'étape suivante.
- **qw-app (ou un autre service) les occupe** : le plus simple est de faire
  passer qw-app derrière ce même Caddy. Publie qw-app sur un autre port (par
  exemple `127.0.0.1:8080`), puis décommente et adapte le bloc prévu à la fin
  de `deploy/Caddyfile` avec son propre sous-domaine. Les deux applis
  partagent alors le même HTTPS sans se gêner.

Ouvre aussi les ports dans le pare-feu si `ufw` est actif (et dans le
pare-feu réseau OVH si tu l'as activé dans le manager) :

```bash
sudo ufw allow 80/tcp && sudo ufw allow 443/tcp && sudo ufw allow 443/udp
```

## 2. Créer le domaine DuckDNS

1. Sur <https://www.duckdns.org>, connecte-toi et crée un sous-domaine, par
   exemple `volley-rusty` → `volley-rusty.duckdns.org`.
2. Dans le champ **current ip**, mets l'IPv4 publique du VPS (`curl -4
ifconfig.me` sur le VPS) et clique sur **update ip**.
3. Vérifie depuis ta machine : `dig +short volley-rusty.duckdns.org` doit
   renvoyer l'IP du VPS.

L'IP d'un VPS OVH est fixe : pas besoin de script de mise à jour DuckDNS.

## 3. Préparer le VPS (Ubuntu 26.04)

Docker et le plugin Compose doivent être installés (`docker compose version`
doit répondre). Ensuite, crée un utilisateur dédié au déploiement :

```bash
sudo adduser --disabled-password --gecos '' deploy
sudo usermod -aG docker deploy
sudo install -d -o deploy -g deploy /opt/volleyball-manager
```

> Être membre du groupe `docker` équivaut à des droits root sur la machine :
> la clé SSH de cet utilisateur doit donc rester uniquement dans les secrets
> GitHub.

Crée le fichier `.env` du déploiement :

```bash
sudo -u deploy tee /opt/volleyball-manager/.env >/dev/null <<'ENV'
VBM_DOMAIN=volley-rusty.duckdns.org
ACME_EMAIL=
ENV
```

`ACME_EMAIL` est facultatif (alertes d'expiration Let's Encrypt).

## 4. Créer la clé SSH de déploiement

Sur **ta machine** (pas sur le VPS), génère une paire de clés réservée à
GitHub Actions :

```bash
ssh-keygen -t ed25519 -C "github-deploy-vbm" -f ~/.ssh/vbm_deploy -N ""
```

Affiche la clé publique (`cat ~/.ssh/vbm_deploy.pub`), puis sur le VPS,
avec ton compte habituel, ajoute-la à l'utilisateur `deploy` :

```bash
sudo install -d -m 700 -o deploy -g deploy /home/deploy/.ssh
echo 'ssh-ed25519 AAAA... github-deploy-vbm' | sudo tee -a /home/deploy/.ssh/authorized_keys
sudo chown deploy:deploy /home/deploy/.ssh/authorized_keys
sudo chmod 600 /home/deploy/.ssh/authorized_keys
```

Teste : `ssh -i ~/.ssh/vbm_deploy deploy@vps-79a99952.vps.ovh.ca docker ps`.

Récupère l'empreinte du serveur pour le secret `DEPLOY_KNOWN_HOSTS` :

```bash
ssh-keyscan -p 22 vps-79a99952.vps.ovh.ca
```

## 5. Renseigner les secrets GitHub

Dans le dépôt : **Settings → Environments → New environment** nommé
`production`, puis **Add environment secret** pour chacun :

| Secret               | Valeur                                                  |
| -------------------- | ------------------------------------------------------- |
| `DEPLOY_HOST`        | `vps-79a99952.vps.ovh.ca` (ou l'IP du VPS)              |
| `DEPLOY_USER`        | `deploy`                                                |
| `DEPLOY_SSH_KEY`     | contenu **complet** de `~/.ssh/vbm_deploy` (clé privée) |
| `DEPLOY_KNOWN_HOSTS` | sortie de la commande `ssh-keyscan` ci-dessus           |
| `DEPLOY_PORT`        | facultatif, seulement si SSH n'écoute pas sur 22        |
| `DEPLOY_PATH`        | facultatif, défaut `/opt/volleyball-manager`            |

L'image est poussée sur GHCR avec le jeton automatique du workflow : aucun
jeton à créer. Ce même jeton (valable le temps du job) sert au VPS pour
télécharger l'image, puis il est déconnecté.

## 6. Premier déploiement

Dans l'onglet **Actions**, ouvre le workflow **Deploy** et clique sur
**Run workflow** (branche `main`). Ensuite, chaque merge sur `main` dont la CI
passe redéploie automatiquement.

Au premier lancement, Caddy obtient le certificat en quelques secondes. Ouvre
`https://volley-rusty.duckdns.org`.

## Exploitation

Depuis `/opt/volleyball-manager` sur le VPS :

```bash
docker compose ps                 # état des conteneurs
docker compose logs -f web        # logs de l'appli
docker compose logs -f caddy      # logs HTTPS / proxy
docker compose restart web        # redémarrer l'appli
```

**Revenir à une version précédente** : chaque image est aussi taguée avec le
SHA du commit. Sur le VPS :

```bash
VBM_IMAGE=ghcr.io/rustyrory/volleyball-manager:<sha> docker compose up -d web
```

ou relance le workflow **Deploy** depuis un ancien commit.

**Tester l'image en local** :

```bash
docker build -t vbm .
docker run --rm -p 3000:3000 vbm   # http://localhost:3000
```

## Plus tard : PostgreSQL

Quand les ligues entre amis arriveront, il suffira d'ajouter un service
`postgres` (avec un volume) dans `deploy/compose.yaml` et de passer l'URL de
connexion au service `web` via le fichier `.env` du VPS.
