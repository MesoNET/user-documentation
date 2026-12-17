---
title: "Migrer d'un GPU H100 passthrough vers un vGPU"
sidebar_position: 2
---

Les VM lancées avec un gabarit `mesonet-*-h100p` utilisent un **GPU H100 complet en passthrough**. Cette offre est temporaire : l'offre GPU cible sur Nova est le **vGPU** (`mesonet-genX*-h100xl-*`). Une VM `h100p` ne peut pas être convertie sur place : le gabarit, l'image (le driver NVIDIA invité est différent) et éventuellement le projet changent.

La migration se fait donc en créant une nouvelle VM vGPU, en migrant les données, puis en basculant l'accès et en supprimant l'ancienne VM.

:::warning À ne pas faire
- Ne pas redimensionner (`openstack server resize`) une VM `h100p` vers un gabarit `h100xl` : le driver passthrough installé dans l'image ne fonctionne pas avec un vGPU.
- Ne pas démarrer un instantané d'une VM `h100p` avec un gabarit vGPU : l'instantané contient le driver passthrough. La nouvelle VM doit démarrer sur une image `*-nvidia-vgpu`.
- Ne pas utiliser une image `*-nvidia-gpu-drivers` avec un gabarit vGPU.
- Ne pas prendre d'instantané d'une VM GPU allumée : sur une VM `h100p` ou vGPU, `openstack server image create` retire le GPU de la VM (il n'est plus visible par `nvidia-smi` jusqu'au redémarrage) et l'instantané peut échouer. Arrêtez la VM avant de créer l'instantané.
:::

## 1. Choisir le profil vGPU et le projet

### Choisir le profil vGPU

Un `h100p` correspond à un H100 complet de 94 Go. Le profil vGPU le plus proche est `94c` : même mémoire vidéo (94 Go) et un seul vGPU par GPU physique. Les profils `47c`, `23c` et `11c` offrent moins de mémoire vidéo et partagent le moteur de calcul avec les autres vGPU du même GPU physique.

| Profil | Mémoire vidéo | vGPU par GPU physique | Gabarit OpenStack | Ressource portail |
|--------|---------------|-----------------------|-------------------|-------------------|
| `94c` | 94 Go | 1 | `mesonet-genX<N>-h100xl-94c` | `vGPU 94c` |
| `47c` | 47 Go | 2 | `mesonet-genX<N>-h100xl-47c` | `vGPU 47c` |
| `23c` | 23 Go | 4 | `mesonet-genX<N>-h100xl-23c` | `vGPU 23c` |
| `11c` | 11 Go | 8 | `mesonet-genX<N>-h100xl-11c` | `vGPU 11c` |

`N` vaut 1, 2, 4, 8, 16 ou 32 vCPU. Les gabarits vGPU sont uniquement de type `gen`, avec environ **2 Go de RAM par vCPU**. À nombre de vCPU égal, une VM vGPU a donc environ deux fois moins de RAM qu'une VM `mesonet-genX<N>-h100p` (4 Go/vCPU), et les types `cpu` (1 Go/vCPU) et `mem` (7 Go/vCPU) n'ont pas d'équivalent vGPU. Adaptez `N` en conséquence : par exemple, `mesonet-genX4-h100p` (4 vCPU, 16 Go de RAM) correspond en mémoire à `mesonet-genX8-h100xl-23c` (8 vCPU, environ 16 Go de RAM).

### Choisir le projet

L'accès vGPU se demande sur le [portail](https://acces.mesonet.fr) avec la ressource **« Nova-Cloud vGPU &lt;profil&gt; »** (par exemple « vGPU 23c ») et la quantité souhaitée. Une fois l'attribution prise en compte, les gabarits du profil et les images `*-nvidia-vgpu` deviennent accessibles dans le projet.

Un projet vGPU est **dédié aux VM vGPU** : les gabarits classiques et les gabarits `h100p` n'y sont plus accessibles. Trois cas :

- **Votre projet `h100p` contient aussi des VM classiques** : demandez un **nouveau projet vGPU dédié** (voir [VM classiques et vGPU : deux projets distincts](/code_form/nova/creer_vm/gpu#demander-laccès-aux-gpu)).
- **Vous voulez migrer sans coupure** : le plus simple est également un **nouveau projet vGPU dédié**, qui permet de garder l'ancienne VM `h100p` allumée pendant la préparation de la nouvelle. En effet, dans un projet vGPU dédié, le quota de VM est plafonné au nombre de vGPU attribués : une VM `h100p` existante dans le même projet consomme ce quota et peut empêcher la création de la VM vGPU.
- **Votre projet ne contient que des VM GPU et vous acceptez une coupure** : vous pouvez demander la ressource vGPU sur ce projet, après avoir sauvegardé puis supprimé l'ancienne VM `h100p`.

:::note Projets historiques en mode mixte
Certains projets historiques restent temporairement en mode mixte pendant leur migration : les gabarits `h100p` et vGPU y coexistent, et le quota de VM n'est pas plafonné par le nombre de vGPU. Le principe reste de séparer à terme les VM classiques et les VM vGPU dans deux projets distincts.
:::

## 2. Préparer l'ancienne VM

Relevez les informations de l'ancienne VM (image, gabarit, clé SSH, groupes de sécurité, volumes, IP flottante, nom DNS) :

``` bash
openstack server show <ancienne-vm>
openstack volume list
openstack floating ip list
openstack security group list
```

Arrêtez les services puis la VM pour que les données soient cohérentes sur le disque. L'arrêt est **obligatoire** avant l'instantané (voir l'avertissement en début de page) :

``` bash
openstack server stop <ancienne-vm>
```

Faites une sauvegarde de l'ancienne VM pour pouvoir revenir en arrière :

``` bash
openstack server image create --name backup-h100p-<date> <ancienne-vm>
```

L'instantané d'une VM GPU prend du temps : comptez environ **40 minutes pour un disque de 50 Go** lors de nos tests. Pendant l'upload, la VM reste en `SHUTOFF` avec l'état de tâche `image_uploading` et ne peut pas être redémarrée (`Cannot 'start' instance ... while it is in task_state image_uploading`). Attendez que l'image soit à l'état `active` avant de continuer.

:::tip Migration sans coupure
L'instantané impose une coupure d'environ 40 minutes. Pour migrer sans coupure, sautez l'instantané : créez d'abord la nouvelle VM dans un nouveau projet vGPU dédié, copiez les données par le réseau ou transférez le volume de données (voir section 4) pendant que l'ancienne VM tourne, puis basculez l'accès (section 5).
:::

:::warning
Cet instantané sert uniquement de sauvegarde de l'ancienne VM `h100p` : il ne doit pas être démarré avec un gabarit vGPU.
:::

Si vos données sont sur un **volume de données distinct** du disque système et que la nouvelle VM est dans le même projet, détachez-le de l'ancienne VM :

``` bash
openstack server remove volume <ancienne-vm> <volume>
```

## 3. Créer la nouvelle VM vGPU

Dans le projet vGPU, recréez si besoin votre clé SSH et vos règles de groupe de sécurité (ils sont propres à chaque projet) :

``` bash
openstack keypair create --public-key ~/.ssh/id_rsa.pub my-key
```

Lancez la nouvelle VM avec l'image vGPU **recommandée** et un gabarit du profil choisi :

``` bash
openstack server create \
    --image ubuntu-24.04-noble-x86_64-nvidia-vgpu \
    --flavor mesonet-genX4-h100xl-23c \
    --network default-net \
    --security-group default \
    --key-name my-key \
    ma-vm-vgpu
```

Remplacez le gabarit et l'image selon vos besoins. L'image `debian-13-generic-amd64-nvidia-vgpu` existe aussi, mais elle est expérimentale (Debian 13 n'est pas supporté comme invité par NVIDIA vGPU). Utilisez toujours le réseau `default-net` et, si plusieurs images portent le même nom, précisez l'ID avec `--image <IMAGE_ID>`.

:::warning Ne pas utiliser `nvidia-licence-dls`
Le réseau `nvidia-licence-dls` est le réseau partagé du serveur de licences NVIDIA (DLS) : il est réservé au port de licence des projets vGPU et partagé entre projets. Ne lancez pas votre VM vGPU sur ce réseau (les IP flottantes associées ne fonctionnent pas correctement). Dans un projet vGPU dédié, `default-net` est le réseau privé du projet, relié au routeur `nvidia-licence-router`.
:::

## 4. Migrer les données

### Volume de données dans le même projet

Cette méthode ne concerne que les **volumes de données supplémentaires** créés séparément (par exemple avec `openstack volume create` puis attachés à la VM). Le disque système de l'ancienne VM — éphémère ou créé depuis l'image — n'est pas réutilisable comme disque de démarrage de la VM vGPU : il contient le driver passthrough. Si vous n'avez pas de volume de données distinct, utilisez la copie par le réseau ou l'instantané importé comme volume secondaire ci-dessous.

Un volume ne peut être attaché qu'à une seule VM à la fois : détachez-le d'abord de l'ancienne VM (étape 2), puis rattachez-le à la nouvelle :

``` bash
openstack server add volume ma-vm-vgpu <volume>
```

Montez-le dans la nouvelle VM et vérifiez que les données sont complètes.

### Volume de données dans un autre projet (transfert de volume)

Si la nouvelle VM est dans un autre projet du même cloud, transférez le volume plutôt que de le recréer : dans l'ancien projet, créez une demande de transfert sur le volume détaché, puis acceptez-la dans le nouveau projet avec l'identifiant et la clé renvoyés :

``` bash
# dans l'ancien projet
openstack volume transfer request create <volume>
# dans le nouveau projet
openstack volume transfer request accept <transfer-id> <auth-key>
openstack server add volume ma-vm-vgpu <volume>
```

La commande `create` renvoie l'identifiant du transfert (`id`) et la clé d'authentification (`auth_key`). Le volume doit être à l'état `available` (détaché) et le projet destinataire doit disposer du quota nécessaire, sinon l'acceptation est refusée. Le volume transféré conserve ses données et peut être monté dans la nouvelle VM.

### Copie par le réseau (alternative entre projets)

Si la nouvelle VM est dans un autre projet, copiez les données par SSH/rsync via les IP flottantes. Si la nouvelle VM n'a pas encore d'IP flottante, allouez-en une temporaire dans le nouveau projet :

``` bash
openstack floating ip create dmz
openstack server add floating ip ma-vm-vgpu <ip-flottante-temporaire>
```

Copiez ensuite les données depuis l'ancienne VM vers la nouvelle (par exemple depuis votre poste de travail) :

``` bash
rsync -avz --progress -e ssh utilisateur@<ancienne-ip-flottante>:/chemin/donnees/ /sauvegarde/donnees/
rsync -avz --progress -e ssh /sauvegarde/donnees/ utilisateur@<nouvelle-ip-flottante>:/chemin/donnees/
```

### Utiliser l'instantané de l'ancienne VM comme volume secondaire

L'instantané créé à l'étape 2 est une image disque : il ne s'attache pas directement à une VM. Il faut d'abord créer un volume à partir de cette image, puis rattacher ce volume à la nouvelle VM.

Si la nouvelle VM est dans le même projet :

``` bash
openstack image list
openstack volume create --image <id-instantane> --size <taille> disque-ancienne-vm
openstack server add volume ma-vm-vgpu disque-ancienne-vm
```

Si la nouvelle VM est dans un autre projet du même cloud, créez le volume dans l'ancien projet puis transférez-le vers le nouveau projet. C'est plus rapide que d'exporter et réimporter l'image (aucun téléchargement du disque) :

``` bash
# dans l'ancien projet
openstack volume create --image <id-instantane> --size <taille> disque-ancienne-vm
openstack volume transfer request create disque-ancienne-vm
# dans le nouveau projet
openstack volume transfer request accept <transfer-id> <auth-key>
openstack server add volume ma-vm-vgpu disque-ancienne-vm
```

Si le transfert n'est pas possible (par exemple si les projets ne sont pas dans le même cloud), téléchargez l'instantané puis importez-le dans le nouveau projet (voir [Instantané de VM](/code_form/nova/gerer_vm/snapshot#migrer-vers-un-autre-projet)) :

``` bash
# dans l'ancien projet
openstack image save --file ancienne-vm.qcow2 <id-instantane>
# dans le nouveau projet
openstack image create --private --disk-format qcow2 --container-format bare --file ancienne-vm.qcow2 ancienne-vm
openstack volume create --image ancienne-vm --size <taille> disque-ancienne-vm
openstack server add volume ma-vm-vgpu disque-ancienne-vm
```

La taille du volume doit être au moins celle de l'image (par exemple 50 Go pour un disque système standard de VM `h100p`). Dans la nouvelle VM, identifiez le disque et montez-le (de préférence en lecture seule d'abord) pour copier les données :

``` bash
lsblk
sudo mount -o ro /dev/vdb1 /mnt/ancienne-vm
# copier les données...
sudo umount /mnt/ancienne-vm
```

Sur une image Ubuntu standard, le volume apparaît en `/dev/vdb` avec la partition racine en `/dev/vdb1`. Adaptez le périphérique (`/dev/vdb1`, `/dev/vdc1`, etc.) et le système de fichiers (LVM, etc.) à votre disque. L'instantané contient l'ancien système et le driver passthrough (par exemple `nvidia-620.70.10` dans `/usr/src`) : utilisez-le uniquement comme volume de données, jamais comme disque de démarrage de la VM vGPU. Pensez à supprimer le volume temporaire (et l'image importée le cas échéant) une fois la migration terminée.

## 5. Basculer l'accès

### Même projet

Dissociez l'IP flottante de l'ancienne VM et associez-la à la nouvelle. La déclaration DNS de l'IP flottante est conservée :

``` bash
openstack server remove floating ip <ancienne-vm> <ip-flottante>
openstack server add floating ip ma-vm-vgpu <ip-flottante>
```

### Nouveau projet

Une IP flottante ne peut pas être déplacée entre projets. Allouez-en une nouvelle dans le projet vGPU, sur le réseau **dmz** :

``` bash
openstack floating ip create --dns-name <nomDNS> --dns-domain nova.u-ga.fr. dmz
openstack server add floating ip ma-vm-vgpu <nouvelle-ip-flottante>
```

Si vous voulez réutiliser le même nom DNS, dissociez puis libérez d'abord l'ancienne IP flottante (sa libération supprime sa déclaration DNS), puis allouez la nouvelle avec le même `--dns-name`. Prévoyez un court délai de propagation DNS.

## 6. Vérifier puis nettoyer

Connectez-vous à la nouvelle VM et vérifiez que le vGPU est bien présent :

``` bash
ssh utilisateur@<ip-flottante>
nvidia-smi
```

Le nom affiché doit correspondre au profil réservé (par exemple `NVIDIA H100XL-11C` pour le profil `11c`, avec environ 11 Go soit 11264 MiB de mémoire) et la mémoire à celle du profil. Testez ensuite votre charge de travail.

Une fois la migration validée :

1. supprimez l'ancienne VM `h100p` et ses volumes ou instantanés devenus inutiles ;
2. libérez l'ancienne IP flottante si elle est dans l'ancien projet ;
3. libérez la ressource **Nova-Cloud GPU H100** (passthrough) et, si besoin, supprimez l'ancien projet sur le [portail](https://acces.mesonet.fr).

Tant que l'ancienne VM n'est pas supprimée, elle reste un point de retour arrière : en cas de problème, vous pouvez la redémarrer et lui réassocier l'IP flottante. Si un instantané a été pris alors que la VM était allumée et que le GPU a disparu de l'invité, un redémarrage de la VM le restaure.
