---
title: "Lancer une VM avec un GPU ou un vGPU (H100)"
sidebar_position: 4
---

La plateforme Nova dispose de **12 GPU NVIDIA H100** répartis sur 3 serveurs hôtes. Ils sont proposés de deux façons :

- en **GPU complet (passthrough)** : la VM se voit attribuer un GPU H100 entier, qui lui est dédié ;
- en **vGPU (GPU partagé)** : le GPU physique est découpé en plusieurs vGPU, chacun avec sa propre mémoire vidéo. Les vGPU d'un même GPU physique se partagent sa puissance de calcul.

Pour créer une VM avec un GPU ou un vGPU, il faut :

- une **image** adaptée, avec les drivers NVIDIA installés,
- un **gabarit** de la gamme `mesonet-*-h100p` (GPU complet) ou `mesonet-*-h100xl-*` (vGPU).

:::warning Migration vers vGPU
L'offre GPU complet (passthrough) est temporaire. Si vous avez déjà une VM `h100p`, suivez la page [Migrer d'un GPU H100 passthrough vers un vGPU](/code_form/nova/gerer_vm/migrer_h100p_vgpu).
:::

## Demander l'accès aux GPU

L'accès aux GPU n'est pas accordé par défaut : il faut **demander la ressource « Nova-Cloud GPU H100 »** dans votre projet sur le [portail](https://acces.mesonet.fr).

Une fois la ressource attribuée à votre projet, les gabarits `mesonet-*-h100p` deviennent visibles dans la liste des gabarits (`openstack flavor list`) et utilisables. Tant que la ressource n'est pas accordée, ces gabarits ne sont simplement pas visibles.

Pour les **vGPU**, une ressource est disponible par profil : demandez celle qui correspond au profil souhaité (par exemple « vGPU 11c » pour un vGPU de 11 Go) en indiquant la quantité voulue. Le [tableau des profils](#les-profils-vgpu-disponibles) donne la correspondance entre la ressource du portail, le profil NVIDIA et le gabarit OpenStack. Les gabarits des profils attribués et les images `*-nvidia-vgpu`, qui ne sont pas publics, sont alors activés pour votre projet.

:::warning VM classiques et vGPU : deux projets distincts
Les VM classiques et les VM vGPU ne sont pas mélangées dans un même projet MesoNET. Si vous avez besoin des deux, demandez **deux projets distincts** sur le [portail](https://acces.mesonet.fr) :

- un **projet standard**, sans ressource vGPU, pour vos VM classiques ;
- un **projet vGPU dédié**, réservé à vos VM vGPU.

Cette séparation garantit le nombre de vGPU attribués : dans un projet vGPU dédié, seuls les gabarits des profils demandés sont accessibles et le quota de VM est plafonné par le nombre de vGPU attribués. Par exemple, un projet avec 2 vGPU `11c` peut lancer au maximum 2 VM utilisant les gabarits `mesonet-genX*-h100xl-11c`.
:::

## GPU complet ou vGPU ?

| | GPU complet (passthrough) | vGPU |
|---|---|---|
| Ressource | 1 GPU H100 entier et dédié | 1 vGPU : mémoire vidéo dédiée, calcul partagé |
| Mémoire vidéo | celle du GPU | 94, 47, 23 ou 11 Go selon le profil |
| Puissance de calcul | maximale, non partagée | partagée entre les vGPU du même GPU physique |
| Gabarits | `mesonet-*-h100p` | `mesonet-genX*-h100xl-*` |
| Images | `*-nvidia-gpu-drivers` | `*-nvidia-vgpu` |
| Cas d'usage | entraînement, calcul intensif | inférence, développement, fine-tuning, formation |

:::tip
Un vGPU avec beaucoup de mémoire (94 ou 47 Go) peut aussi servir à l'entraînement, mais les performances peuvent varier si d'autres vGPU utilisent le même GPU physique. Pour des performances garanties, choisissez un GPU complet.
:::

## Utiliser un GPU complet (passthrough)

### Choisir la bonne image

Les GPU nécessitent une image contenant les **drivers NVIDIA**. Les images suivantes sont disponibles (voir [Images](/code_form/nova/ressources/images)) :

- `ubuntu-24.04-noble-x86_64-nvidia-gpu-drivers`
- `debian-12-generic-amd64-nvidia-gpu-drivers`
- `ubuntu-22.04-jammy-x86_64-nvidia-gpu-drivers`

:::warning Attention
Certaines images existent sous différents formats et portent donc le même nom.
Dans ce cas, utilisez l'ID de l'image souhaitée : `--image <IMAGE_ID>`.
:::

### Choisir le bon gabarit

Les gabarits GPU portent le suffixe `-h100p` et suivent la nomenclature `mesonet-<type>X<nb_cpu>-h100p` (voir [Gabarit](/code_form/nova/ressources/flavor)) :

| Type | Mémoire vive | Exemples |
|------|--------------|----------|
| `gen` | 4 Go/vCPU (équilibré) | `mesonet-genX1-h100p`, `mesonet-genX4-h100p` |
| `cpu` | 1 Go/vCPU | `mesonet-cpuX1-h100p`, `mesonet-cpuX8-h100p` |
| `mem` | 7 Go/vCPU | `mesonet-memX1-h100p`, `mesonet-memX16-h100p` |

Chaque type existe avec 1, 2, 4, 8, 16 ou 32 vCPU. Une VM utilisant un gabarit `-h100p` se voit attribuer un GPU NVIDIA H100 complet.

### Lancer la VM

``` bash
openstack server create \
    --image ubuntu-24.04-noble-x86_64-nvidia-gpu-drivers \
    --flavor mesonet-genX4-h100p \
    --network default-net \
    --security-group default \
    --key-name my-key \
    my-gpu-instance
```

## Utiliser un vGPU

### Les profils vGPU disponibles

Un des serveurs GPU de Nova est équipé de **4 GPU NVIDIA H100 SXM5 de 94 Go** configurés en **vGPU SR-IOV**. Chaque GPU physique est découpé en vGPU de taille identique, selon les profils suivants :

| Ressource portail MesoNET | Profil NVIDIA | Mémoire vidéo | vGPU par GPU physique | Gabarit OpenStack associé |
|--------------------------|---------------|---------------|-----------------------|---------------------------|
| `vGPU 94c` | `H100XL-94C` | 94 Go | 1 | `mesonet-genX<N>-h100xl-94c` |
| `vGPU 47c` | `H100XL-47C` | 47 Go | 2 | `mesonet-genX<N>-h100xl-47c` |
| `vGPU 23c` | `H100XL-23C` | 23 Go | 4 | `mesonet-genX<N>-h100xl-23c` |
| `vGPU 11c` | `H100XL-11C` | 11 Go | 8 | `mesonet-genX<N>-h100xl-11c` |

Par exemple, en demandant la ressource « vGPU 11c » sur le portail, vous obtenez un vGPU `H100XL-11C` ; dans OpenStack, lancez votre VM avec un gabarit `mesonet-genX<N>-h100xl-11c`.

Dans le nom d'un profil :

- `H100XL` désigne la famille de vGPU des H100 SXM5 94 Go ;
- le nombre (`94`, `47`, `23`, `11`) est la **mémoire vidéo (framebuffer) en Go** allouée au vGPU ;
- le suffixe `C` correspond à la gamme **NVIDIA vGPU for Compute**, optimisée pour le calcul et CUDA.

Ces vGPU sont de type **time-sliced** : la mémoire vidéo est dédiée, mais le moteur de calcul du GPU physique est partagé dans le temps entre les vGPU. La liste complète des profils H100, y compris les profils MIG-backed, est disponible dans la [documentation NVIDIA — Hopper H100 vGPU Types](https://docs.nvidia.com/ai-enterprise/release-8/latest/infra-software/vgpu/reference/hopper-h100.html).

### Choisir la bonne image

Les vGPU nécessitent une image avec le **driver vGPU invité** et la configuration du serveur de licences NVIDIA :

- `ubuntu-24.04-noble-x86_64-nvidia-vgpu` (**recommandée**) ;
- `debian-13-generic-amd64-nvidia-vgpu` (expérimentale : Debian 13 n'est pas supporté comme invité par NVIDIA vGPU).

Ces images ne sont pas publiques : elles sont partagées avec votre projet lors de l'activation de l'accès vGPU. La licence NVIDIA vGPU for Compute est gérée par la plateforme, aucune configuration supplémentaire n'est nécessaire.

:::warning Attention
N'utilisez pas les images `*-nvidia-gpu-drivers` (prévues pour le passthrough) avec un gabarit vGPU : le driver invité vGPU est différent.
:::

### Choisir le bon gabarit

Les gabarits vGPU suivent la nomenclature `mesonet-genX<N>-h100xl-<profil>` :

- `N` = nombre de vCPU : 1, 2, 4, 8, 16 ou 32 ;
- `<profil>` = `94c`, `47c`, `23c` ou `11c` (mémoire vidéo du vGPU) ;
- mémoire vive : environ 2 Go par vCPU ;
- disque système : 50 Go.

Par exemple, `mesonet-genX4-h100xl-23c` fournit 4 vCPU, environ 8 Go de RAM et un vGPU de 23 Go de mémoire vidéo.

### Lancer la VM

``` bash
openstack server create \
    --image ubuntu-24.04-noble-x86_64-nvidia-vgpu \
    --flavor mesonet-genX4-h100xl-23c \
    --network default-net \
    --security-group default \
    --key-name my-key \
    my-vgpu-instance
```

:::note
Utilisez **toujours** le réseau [**default-net**](/code_form/nova/ressources/reseau#réseau-privé) pour lancer vos instances ! N'utilisez pas le réseau `nvidia-licence-dls` : il est réservé au port de licence NVIDIA (DLS) et partagé entre projets.
:::

## Vérifier le GPU

Une fois connecté à la VM (voir [Accès à la VM](/code_form/nova/creer_vm/acces_vm)), vérifiez que le GPU est bien présent :

``` bash
nvidia-smi
```

Le nom du GPU affiché correspond au profil réservé (par exemple `NVIDIA H100XL-23C`) et la mémoire affichée à celle du profil.