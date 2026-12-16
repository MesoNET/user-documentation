---
title: "Gérer sa VM"
---

Même si ce sont des machines virtuelles et non physiques, elles sont malgré tout hebergées sur des serveurs physiques et utilisent des ressources tant qu'elles sont en fonctionnement.

C'est pourquoi il est important de ne pas oublier de stopper les machines qui n'ont pas besoin de fonctionner en continu et de supprimer celles qui ne sont plus utiles, afin de libérer les ressources allouées.


## Résumé des commandes essentielles

### Créer un instantané
Pour sauvegarder l'état d'une instance (dans le but d'une restauration ou d'une migration), il est possible de faire un instantané.

``` bash
openstack server image create <instance> --name myInstanceSnapshot
```

:::note
Assurez-vous d'abord que l'instance soit bien arrêtée, sinon les données ne sont pas assurées d'être vidées sur le disque.
:::

### Migrer une VM GPU h100p vers un vGPU
Si vous avez une VM avec un GPU H100 complet (gabarit `mesonet-*-h100p`), elle doit être migrée vers un vGPU : voir [Migrer d'un GPU H100 passthrough vers un vGPU](/code_form/nova/gerer_vm/migrer_h100p_vgpu).


### Stopper/supprimer une instance
Stoppez une instance qui n'a pas besoin de fonctionner en continue.
``` bash
openstack server stop <instance>
```

Supprimez définitivement une instance devenue inutile pour libérer les ressources allouées.
``` bash
openstack server delete <instance>
```


:::tip
En plus, c'est bon pour la planète !
:::