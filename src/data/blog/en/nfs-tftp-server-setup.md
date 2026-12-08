---
title: "Installing and Configuring NFS and TFTP Servers"
description: "Set up and verify NFS and TFTP services on Ubuntu, including shared directories, export rules, service control, client mounts, and common failures."
pubDatetime: 2019-11-04T16:46:45+08:00
tags:
  - Installation
  - NFS
  - TFTP
draft: false
ogImage: "https://static.dengjiaaa.workers.dev/posts/legacy-nfs-tftp-01.jpg"
---

![A road crossing a desert toward snow-capped mountains](https://static.dengjiaaa.workers.dev/posts/legacy-nfs-tftp-01.jpg)

# NFS

> NFS (Network FileSystem) is a network file storage system.

## Installation

**Update the software package list**

```bash
# sudo apt-get update
```

**Install the NFS server**

```bash
# sudo apt-get install nfs-kernel-server nfs-common
```

Here, `nfs-common` is the client package and `nfs-kernel-server` is the server package.

## Configuration

```text
# sudo vim /etc/export
# /etc/exports: the access control list for filesystems which may be exported
#               to NFS clients.  See exports(5).
#
# Example for NFSv2 and NFSv3:
# /srv/homes       hostname1(rw,sync,no_subtree_check) hostname2(ro,sync,no_subtree_check)
#
# Example for NFSv4:
# /srv/nfs4        gss/krb5i(rw,sync,fsid=0,crossmnt,no_subtree_check)
# /srv/nfs4/homes  gss/krb5i(rw,sync,no_subtree_check)
/home/farsight/nfsdir *(rw,sync,no_subtree_check)
```

![A terminal showing the NFS /etc/exports configuration](https://static.dengjiaaa.workers.dev/posts/legacy-nfs-tftp-02.jpg)

> The NFS configuration file is `/etc/exports`, and its format is as follows:\
> `<shared-directory> client1(options) [client2(options) ...]`\
> Where:\
>     Shared directory: the directory that NFS shares with clients.\
>     Clients: hosts on the network that may access this directory. Separate multiple clients with spaces.\
>     Options: access permissions and user mappings for the directory. Separate multiple options with commas.\
> For example:\
>     `/home/farsight/nfsdir *(rw,sync,no_subtree_check)`
>
> Ways to specify clients\
>     A host by IP address: `192.168.0.100`\
>     All hosts in a subnet: `192.168.0.0/24` or `192.168.0.0/255.255.255.0`\
>     A host by domain name: `nfs.farsight.com`\
>     All hosts in a domain: `*.farsight.com`\
>     All hosts: `*`
>
> Option reference\
>     `ro`: share the directory as read-only;\
>     `rw`: allow read and write access;\
>     `all_squash`: map every visiting user to the anonymous user or group;\
>     `no_all_squash` (default): match visiting users against local users first, then map unmatched users to the anonymous user or group;\
>     `root_squash` (default): map visiting root users to the anonymous user or group;\
>     `no_root_squash`: preserve root privileges for visiting root users;\
>     `anonuid=`: set the local UID used for anonymous access; defaults to nfsnobody (65534);\
>     `anongid=`: set the local GID used for anonymous access; defaults to nfsnobody (65534);\
>     `secure` (default): only allow clients to connect from TCP/IP ports below 1024;\
>     `insecure`: allow clients to connect from TCP/IP ports above 1024;\
>     `sync`: write data synchronously to the memory buffer and disk. This is slower, but keeps data consistent;\
>     `async`: keep data in the memory buffer and write it to disk only when necessary;\
>     `wdelay` (default): check for related write operations and batch them together for better efficiency;\
>     `no_wdelay`: execute write operations immediately; use it together with `sync`;\
>     `subtree_check` (default): when the exported directory is a subdirectory, have the NFS server check permissions on its parent directories;\
>     `no_subtree_check`: skip the parent-directory permission check even for a subdirectory export, which can improve efficiency.

## Server operations

```bash
# Stop the server
# sudo /etc/init.d/nfs-kernel-server stop
[ ok ] Stopping nfs-kernel-server (via systemctl): nfs-kernel-server.service.

# Start the server
# sudo /etc/init.d/nfs-kernel-server start
[ ok ] Starting nfs-kernel-server (via systemctl): nfs-kernel-server.service.

# Restart the server
# sudo /etc/init.d/nfs-kernel-server restart
[ ok ] Restarting nfs-kernel-server (via systemctl): nfs-kernel-server.service.
```

## NFS commands

> **exportfs**\
>   Apply changes without restarting the NFS service. Options:\
>   `-a` export or unexport everything in `/etc/exports`\
>   `-r` reread `/etc/exports` and synchronize `/etc/exports` and `/var/lib/nfs/xtab`\
>   `-u` unexport one directory (together with `-a`, unexport every directory in `/etc/exports`)\
>   `-v` print detailed information while exporting
>
> **nfsstat**\
>   Inspect NFS runtime status.
>
> **rpcinfo**\
>   Inspect RPC service registration.\
>   Relevant option:\
>   `-p` show all ports and programs.\
>   Example:\
>   `rpcinfo -p localhost` # list the local RPC registrations.
>
> **showmount**\
>   Query NFS shared-directory information. Options:\
>   `-a` show directories already mounted by clients\
>   `-e IP-or-hostname` show the directories exported by that address

## Mount example

```bash
mount -t nfs -o nolock nfs-server-hostname/IP:/nfs-shared-directory /mount-directory
```

# TFTP

> TFTP (Trivial File Transfer Protocol) is a simple file transfer protocol.

## Installation

**Update the software package list**

```bash
# sudo apt-get update
```

**Install the tftpd-hpa server**

```bash
# sudo apt-get install tftpd-hpa tftp-hpa
```

## Read the tftp client and tftpd server manuals

```bash
# man tftp
tftp [ options... ] [host [port]] [-c command]
...

# man tftpd
in.tftpd [options...]  directory...
...
```

## Configuration

```text
# sudo vim /etc/default/tftped-hpa
TFTP_USERNAME="tftp"            # default login user
TFTP_DIRECTORY="/home/farsight/tftpdir" # download directory for the tftpd-hpa server [this directory is arbitrary]
TFTP_ADDRESS="0.0.0.0:69"       # IP address and port
TFTP_OPTIONS="-l -c -s"

# -l: start TFTP in standalone/listen mode instead of launching it from xinetd
# -c: allow new files to be created. By default, TFTP only overwrites existing files
# -s: change the TFTP root directory. With -s, clients no longer need to specify a directory and use the directory configured here instead.
```

## Testing

```bash
# Stop the server
# sudo /etc/init.d/tftpd-hpa stop
[ ok ] Stopping tftpd-hpa (via systemctl): tftpd-hpa.service.

# Start the server
# sudo /etc/init.d/tftpd-hpa start
[ ok ] Starting tftpd-hpa (via systemctl): tftpd-hpa.service.

# Restart the server
# sudo /etc/init.d/tftpd-hpa restart
[ ok ] Restarting tftpd-hpa (via systemctl): tftpd-hpa.service.
```

```bash
# tftp 192.168.2.1
tftp> ?
tftp-hpa 5.2
Commands may be abbreviated.  Commands are:

connect     connect to remote tftp
mode        set file transfer mode
put         send file
get         receive file
quit        exit tftp
verbose     toggle verbose mode
trace       toggle packet tracing
literal     toggle literal mode, ignore ':' in file name
status      show current status
binary      set mode to octet
ascii       set mode to netascii
rexmt       set per-packet transmission timeout
timeout     set total retransmission timeout
?           print help information
help        print help information
```

![A terminal showing TFTP client help output](https://static.dengjiaaa.workers.dev/posts/legacy-nfs-tftp-03.jpg)

```text
tftp> get filename
tftp> put filename
```

## Common errors

```text
# tftp 192.168.2.131

tftp> put 1.txt
tftp: 1.txt: No such file or directory ---> the file does not exist in the current directory

tftp> put 2.txt
Error code 1: File not found ---> the server does not allow uploads
```
