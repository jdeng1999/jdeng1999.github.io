---
title: "安装配置NFS+TFTP服务器"
description: "在 Ubuntu 上安装、配置和验证 NFS 与 TFTP 服务，包括共享目录、导出规则、服务控制、客户端挂载及常见错误处理。"
pubDatetime: 2019-11-04T16:46:45+08:00
tags:
  - 安装
  - NFS
  - TFTP
draft: false
ogImage: "https://static.dengjiaaa.workers.dev/posts/legacy-nfs-tftp-01.jpg"
---

![一条穿过荒漠通向雪山的公路](https://static.dengjiaaa.workers.dev/posts/legacy-nfs-tftp-01.jpg)

# NFS

> NFS（Network FileSystem），网络文件存储系统。

## 安装

**更新软件列表**

```bash
# sudo apt-get update
```

**安装nfs服务器**

```bash
# sudo apt-get install nfs-kernel-server nfs-common
```

其中：`nfs-common` 是客户端、`nfs-kernel-server` 是服务器端。

## 配置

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

![终端中显示 NFS 的 /etc/exports 配置内容](https://static.dengjiaaa.workers.dev/posts/legacy-nfs-tftp-02.jpg)

> NFS 的配置文件 `/etc/exports`，其格式如下：\
> `<共享目录> 客户端1(选项) [客户端2(选项) …]`\
> 其中：\
>     共享目录：NFS 共享给客户机的目录。\
>     客户端：网络中可以访问此目录的主机。多个客户端以空格分隔。\
>     选项：设置目录的访问权限、用户映射等，多个选项以逗号分隔。\
> 例如：\
>     `/home/farsight/nfsdir *(rw,sync,no_subtree_check)`
>
> 客户端的指定方式\
>     指定 IP 地址的主机：`192.168.0.100`\
>     指定子网中的所有主机：`192.168.0.0/24` 或 `192.168.0.0/255.255.255.0`\
>     指定域名的主机：`nfs.farsight.com`\
>     指定域中的所有主机：`*.farsight.com`\
>     所有主机：`*`
>
> 选项说明\
>     `ro`：共享目录只读；\
>     `rw`：共享目录可读可写；\
>     `all_squash`：所有访问用户都映射为匿名用户或用户组；\
>     `no_all_squash`（默认）：访问用户先与本机用户匹配，匹配失败后再映射为匿名用户或用户组；\
>     `root_squash`（默认）：将来访的 root 用户映射为匿名用户或用户组；\
>     `no_root_squash`：来访的 root 用户保持 root 帐号权限；\
>     `anonuid=`：指定匿名访问用户的本地用户 UID，默认为 nfsnobody（65534）；\
>     `anongid=`：指定匿名访问用户的本地用户组 GID，默认为 nfsnobody（65534）；\
>     `secure`（默认）：限制客户端只能从小于 1024 的 TCP/IP 端口连接服务器；\
>     `insecure`：允许客户端从大于 1024 的 TCP/IP 端口连接服务器；\
>     `sync`：将数据同步写入内存缓冲区与磁盘中，效率低，但可以保证数据的一致性；\
>     `async`：将数据先保存在内存缓冲区中，必要时才写入磁盘；\
>     `wdelay`（默认）：检查是否有相关的写操作，如果有则将这些写操作一起执行，这样可以提高效率；\
>     `no_wdelay`：若有写操作则立即执行，应与 `sync` 配合使用；\
>     `subtree_check`（默认）：若输出目录是一个子目录，则 NFS 服务器将检查其父目录的权限；\
>     `no_subtree_check`：即使输出目录是一个子目录，NFS 服务器也不检查其父目录的权限，这样可以提高效率。

## 服务器操作

```bash
# 停止服务器
# sudo /etc/init.d/nfs-kernel-server stop
[ ok ] Stopping nfs-kernel-server (via systemctl): nfs-kernel-server.service.

# 启动服务器
# sudo /etc/init.d/nfs-kernel-server start
[ ok ] Starting nfs-kernel-server (via systemctl): nfs-kernel-server.service.

# 重启服务器
# sudo /etc/init.d/nfs-kernel-server restart
[ ok ] Restarting nfs-kernel-server (via systemctl): nfs-kernel-server.service.
```

## NFS相关命令

> **exportfs**\
>   不重启 NFS 服务应用更新，相关选项如下：\
>   `-a` 全部挂载或卸载 `/etc/exports` 中的内容\
>   `-r` 重新读取 `/etc/exports` 中的信息，并同步更新 `/etc/exports`、`/var/lib/nfs/xtab`\
>   `-u` 卸载单一目录（和 `-a` 一起使用为卸载所有 `/etc/exports` 文件中的目录）\
>   `-v` 在 export 的时候，将详细的信息输出到屏幕上。
>
> **nfsstat**\
>   查看 NFS 的运行状态。
>
> **rpcinfo**\
>   查看 RPC 服务注册情况。\
>   相关选项：\
>   `-p` 显示所有的端口与程序信息。\
>   示例：\
>   `rpcinfo -p localhost` # 列出本机的 RPC 注册状况。
>
> **showmount**\
>   查询 NFS 共享目录信息，相关选项如下：\
>   `-a` 显示已经与客户端连接上的目录信息\
>   `-e IP或者hostname` 显示此 IP 地址分享出来的目录

## 挂载演示

```bash
mount -t nfs -o nolock nfs服务器主机名/IP:/nfs共享目录 /挂载目录
```

# TFTP

> TFTP（Trivial File Transfer Protocol），简单文件传输协议。

## 安装

**更新软件列表**

```bash
# sudo apt-get update
```

**安装tftpd-hpa服务器**

```bash
# sudo apt-get install tftpd-hpa tftp-hpa
```

## 查看客户端tftp和服务器tftpd的帮助文档

```bash
# man tftp
tftp [ options... ] [host [port]] [-c command]
...

# man tftpd
in.tftpd [options...]  directory...
...
```

## 配置

```text
# sudo vim /etc/default/tftped-hpa
TFTP_USERNAME="tftp"            # 默认登录的用户名
TFTP_DIRECTORY="/home/farsight/tftpdir" # 这是 tftpd-hpa 服务器的下载目录【这个目录是随意选的】
TFTP_ADDRESS="0.0.0.0:69"       # 指定 IP 和端口号
TFTP_OPTIONS="-l -c -s"

# -l：以 standalone/listen 模式启动 TFTP 服务，而不是从 xinetd 启动
# -c：可创建新文件。默认情况下 TFTP 只允许覆盖原有文件而不能创建新文件
# -s：改变 TFTP 启动的根目录，加了 -s 后，客户端使用 TFTP 时，不再需要输入指定目录，而是使用配置文件中写好的目录。
```

## 测试使用

```bash
# 停止服务器
# sudo /etc/init.d/tftpd-hpa stop
[ ok ] Stopping tftpd-hpa (via systemctl): tftpd-hpa.service.

# 启动服务器
# sudo /etc/init.d/tftpd-hpa start
[ ok ] Starting tftpd-hpa (via systemctl): tftpd-hpa.service.

# 重启服务器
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

![终端中显示 TFTP 客户端帮助命令的输出](https://static.dengjiaaa.workers.dev/posts/legacy-nfs-tftp-03.jpg)

```text
tftp> get 文件名
tftp> put 文件名
```

## 常见错误

```text
# tftp 192.168.2.131

tftp> put 1.txt
tftp: 1.txt: No such file or directory ---> 当前目录下没有文件

tftp> put 2.txt
Error code 1: File not found ---> 服务器不允许上传文件
```
