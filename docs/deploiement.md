# Déploiement sur le VPS

L'appli tourne sur le VPS dans un conteneur Docker qui n'écoute qu'en local
(`127.0.0.1:3001`). Le nginx déjà installé sur l'hôte (qui sert aussi qw-app)
la publie sur son propre domaine, en HTTPS via certbot. Chaque CI verte sur
`main` déclenche le workflow **Deploy** : il construit l'image, la pousse sur
GitHub Container Registry (`ghcr.io/rustyrory/volleyball-manager`), puis se
connecte en SSH au VPS pour lancer `docker compose pull && docker compose up -d`.

```
navigateur ──HTTPS──▶ nginx (hôte, 80/443) ──▶ conteneur web (127.0.0.1:3001)
                              └──────────────▶ qw-app (inchangée)
```

| Fichier                                | Rôle                                                |
| -------------------------------------- | --------------------------------------------------- |
| `Dockerfile`                           | Image Next.js en mode `standalone` (Node 22 Alpine) |
| `deploy/compose.yaml`                  | Service `web` lancé sur le VPS                      |
| `deploy/env.example`                   | Modèle du fichier `.env` à créer sur le VPS         |
| `deploy/nginx/volleyball-manager.conf` | Vhost nginx à installer une fois                    |
| `.github/workflows/deploy.yml`         | Build, push sur GHCR et déploiement SSH             |

Les étapes 1 à 6 ne se font qu'une fois. Aucune ne modifie la conf de qw-app :
on ajoute un fichier de vhost séparé, et `nginx -t` vérifie tout avant chaque
rechargement.

## 1. Regarder la conf nginx existante

Avant de toucher à quoi que ce soit :

```bash
ls -l /etc/nginx/sites-enabled/ /etc/nginx/conf.d/
sudo nginx -T 2>/dev/null | grep -nE 'server_name|listen|proxy_pass|map \$http_upgrade'
sudo ss -tlnp | grep -E '127.0.0.1:300[0-9]|:300[0-9]\b'
```

Points à vérifier :

- **Un bloc `default_server`** ou un `server_name _;` qui attrape tout : pas
  gênant, notre vhost a son propre `server_name`.
- **Le port 3001** est-il libre ? Sinon, choisis-en un autre et reporte-le
  dans `.env` (`VBM_PORT`) et dans le `proxy_pass` du vhost.
- **`map $http_upgrade $connection_upgrade`** déjà défini ailleurs ? Alors
  supprime ce bloc de notre vhost (sinon `nginx -t` signale un doublon).

## 2. Créer le domaine DuckDNS

1. Sur <https://www.duckdns.org>, crée un sous-domaine, par exemple
   `volley-rustyrory` → `volley-rustyrory.duckdns.org`.
2. Dans **current ip**, mets l'IPv4 publique du VPS (`curl -4 ifconfig.me`
   sur le VPS) et clique sur **update ip**.
3. Vérifie : `dig +short volley-rustyrory.duckdns.org` doit renvoyer l'IP du VPS.

L'IP d'un VPS OVH est fixe : pas besoin de script de mise à jour DuckDNS.

## 3. Préparer le dossier et l'utilisateur de déploiement

```bash
sudo adduser --disabled-password --gecos '' deploy
sudo usermod -aG docker deploy
sudo install -d -o deploy -g deploy /opt/volleyball-manager
echo 'VBM_PORT=3001' | sudo -u deploy tee /opt/volleyball-manager/.env
```

> Être membre du groupe `docker` équivaut à des droits root sur la machine :
> la clé SSH de cet utilisateur doit rester uniquement dans les secrets GitHub.

## 4. Ajouter le vhost nginx et le certificat HTTPS

Copie `deploy/nginx/volleyball-manager.conf` du dépôt dans
`/etc/nginx/sites-available/volleyball-manager.conf` (le domaine
`volley-rustyrory.duckdns.org` y est déjà), puis :

```bash
sudo ln -s /etc/nginx/sites-available/volleyball-manager.conf /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
```

Si `nginx -t` signale une erreur, rien n'est rechargé : qw-app continue de
tourner. Corrige, ou supprime le lien pour revenir en arrière.

Ensuite le certificat (certbot modifie uniquement notre vhost) :

```bash
sudo apt install certbot python3-certbot-nginx   # si pas déjà installé
sudo certbot --nginx -d volley-rustyrory.duckdns.org
```

Le renouvellement est automatique (timer systemd `certbot.timer`).

Tant que le premier déploiement n'a pas eu lieu, le domaine répond **502** :
c'est normal, le conteneur n'existe pas encore.

## 5. Créer la clé SSH de déploiement

Sur **ta machine** (pas sur le VPS) :

```bash
ssh-keygen -t ed25519 -C "github-deploy-vbm" -f ~/.ssh/vbm_deploy -N ""
cat ~/.ssh/vbm_deploy.pub
```

Sur le VPS, ajoute cette clé publique à l'utilisateur `deploy` :

```bash
sudo install -d -m 700 -o deploy -g deploy /home/deploy/.ssh
echo 'ssh-ed25519 AAAA... github-deploy-vbm' | sudo tee -a /home/deploy/.ssh/authorized_keys
sudo chown deploy:deploy /home/deploy/.ssh/authorized_keys
sudo chmod 600 /home/deploy/.ssh/authorized_keys
```

Teste depuis ta machine :
`ssh -i ~/.ssh/vbm_deploy deploy@vps-79a99952.vps.ovh.ca docker ps`.

Récupère l'empreinte du serveur pour le secret `DEPLOY_KNOWN_HOSTS` :

```bash
ssh-keyscan vps-79a99952.vps.ovh.ca
```

## 6. Renseigner les secrets GitHub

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

## 7. Premier déploiement

Une fois la PR fusionnée : onglet **Actions** → workflow **Deploy** →
**Run workflow** (branche `main`). Ensuite, chaque merge sur `main` dont la CI
passe redéploie automatiquement. Ouvre `https://volley-rustyrory.duckdns.org`.

## Exploitation

Depuis `/opt/volleyball-manager` sur le VPS :

```bash
docker compose ps             # état du conteneur
docker compose logs -f web    # logs de l'appli
docker compose restart web    # redémarrer l'appli
curl -I http://127.0.0.1:3001 # tester l'appli sans passer par nginx
```

**Revenir à une version précédente** : chaque image est aussi taguée avec le
SHA du commit.

```bash
VBM_IMAGE=ghcr.io/rustyrory/volleyball-manager:<sha> docker compose up -d web
```

**Tester l'image en local** :

```bash
docker build -t vbm .
docker run --rm -p 3000:3000 vbm   # http://localhost:3000
```

## Plus tard : PostgreSQL

Quand les ligues entre amis arriveront, il suffira d'ajouter un service
`postgres` (avec un volume) dans `deploy/compose.yaml` et de passer l'URL de
connexion au service `web` via le fichier `.env` du VPS.
