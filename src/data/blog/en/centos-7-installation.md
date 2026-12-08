---
title: "Installing CentOS 7 and Setting It Up"
description: "A practical record of installing CentOS 7 in a virtual machine, configuring networking and package repositories, and deploying Docker, MySQL, Redis, and Tomcat."
pubDatetime: 2021-09-07T00:00:00+08:00
tags:
  - CentOS7
  - Docker
  - MySQL
  - Redis
  - Tomcat
draft: false
---

### Introduction

I reinstall CentOS 7 often and keep forgetting the configuration steps, so I am writing them down briefly to avoid working blindly.

### Installing and configuring CentOS 7 in a VM

Reference:\
<https://blog.csdn.net/babyxue/article/details/80970526>

### Configuring connectivity (internet access and host/VM communication)

Use bridged networking. Reference:

<https://www.cnblogs.com/DJOSIMON/p/14927176.html>

### Working with the CentOS 7 Linux distribution

#### Check the version

```bash
# 1. Check the CentOS image version
[root@c7 dev]# cat /etc/redhat-release
CentOS Linux release 7.9.2009 (Core)

# ...
```

#### Configure domestic package mirrors

- Back up the repository files

`cd /etc/yum.repos.d/ && mkdir repo_bak && cp *.repo repo_bak`

- Download the Alibaba Cloud mirror configuration

`wget http://mirrors.aliyun.com/repo/Centos-7.repo`

- Clear the yum cache and generate a new one

`yum clean all && yum makecache`

- Install the EPEL repository

`yum list | grep epel-release`

`yum install -y epel-release`

- Download the Alibaba Cloud EPEL mirror configuration

`wget -O /etc/yum.repos.d/epel-7.repo http://mirrors.aliyun.com/repo/epel-7.repo`

- Clear the yum cache again and generate a new one

`yum clean all && yum makecache`

- List enabled and all repositories

`yum repolist enabled`

`yum repolist all`

- Update

`yum update`

- Common yum commands

```text
Common yum commands
Remove software: yum remove AAA-x.x.x.rpm or yum erase foo-x.x.x.rpm
Upgrade software: yum upgrade AAA or yum update AAA
Query information: yum info AAA
Search for software (for example, packages containing foo): yum search AAA
Show package dependencies: yum deplist AAA

　　 -q quiet mode
　　 -t tolerate errors
　　-R[minutes] set the wait time
　　-y answer yes automatically
　　--skip-broken ignore dependency problems
　　--nogpgcheck ignore GPG verification

　　check-update check for updatable packages
　　clean all    clear all [caches]
　　clean packages clear temporary package files (files under /var/cache/yum)
　　clean headers  clear rpm header files
　　clean oldheaders clear old rpm header files
　　deplist list package dependencies
　　list list installable and updatable RPM packages
　　list installed list installed packages
　　list extras list installed packages that are not in a repository
　　info show information about installable and updatable RPM packages
　　info installed show information about installed packages (similar to the -qa parameter)
　　install[RPM package] install a package
　　localinstall install a local RPM package
　　update[RPM package] update a package
　　upgrade upgrade the system
　　search[keyword] search for packages
　　provides[keyword] search for a specific package filename
　　reinstall[RPM package] reinstall a package
　　repolist show the repository configuration
　　resolvedep specify dependencies
　　remove[RPM package] remove a package
    makecache  generate the cache
```

### Firewall

- Status

`systemctl status firewalld.service`

- Stop

`systemctl stop firewalld.service`

- Disable permanently

`systemctl disable firewalld.service`

### Client tool

- MobaXterm

### Installing ZooKeeper (standalone and cluster)

Reference: [kafka_with_zookeeper](https://mp.weixin.qq.com/s?__biz=MzkwMDE1MzkwNQ==&mid=2247496058&idx=1&sn=f3265299d90fde9dd9a4f4afe88411f8&source=41#wechat_redirect)

### Installing Docker

- Install Docker

> Note: `-y` means do not prompt and use the default configuration. Wait for the completion message.

`yum install -y docker`

- Check whether the installation succeeded

> Note: the command lists installed yum packages and filters the Docker installation information, as shown below.

```bash
docker.x86_64                           2:1.13.1-209.git7d71120.el7.centos
docker-client.x86_64                    2:1.13.1-209.git7d71120.el7.centos
docker-common.x86_64                    2:1.13.1-209.git7d71120.el7.centos
```

`yum list installed | grep docker`

- Start the Docker service\
  `systemctl start docker`

- Check whether it started successfully\
  `systemctl status docker`

- Check the Docker version and information\
  `docker -v`\
  `docker info`

- Change the image pull registry

> The official registry is overseas, so downloads can be slow. You can configure a mirror.

```bash
{
    "registry-mirrors": [
        "http://hub-mirror.c.163.com",
        "https://docker.mirrors.ustc.edu.cn",
        "https://registry.docker-cn.com"
    ]
}
```

`vim /etc/docker/daemon.json`

- Restart Docker

`systemctl restart docker`

- Search for Docker images

`docker search <image-name>`

#### Deploying MySQL with Docker

- Pull the MySQL image

> Note: `docker pull` uses the official registry by default (speed has already been improved by configuring a mirror). In `mysql:8.0`, `mysql` is the image name and `8.0` is the image tag.

`docker pull mysql:8.0`

- Check the installed image\
  `docker images`

- Start the image in Docker

> Note:\
> `--name` sets the service alias at startup\
> `-p` maps ports using host-port:container-port\
> `-e` sets the root account password\
> `-d` runs image:tag in daemon mode

`docker run --name mysql8.0 -p 3306:3306 -e MYSQL_ROOT_PASSWORD=123456 -d mysql:8.0`

- Check the running image

```bash
CONTAINER ID        IMAGE               COMMAND                  CREATED             STATUS              PORTS                               NAMES
7f0079ac6e6c        mysql:8.0           "docker-entrypoint..."   32 minutes ago      Up 32 minutes       0.0.0.0:3306->3306/tcp, 33060/tcp   mysql8.0
```

`docker ps -a`

- Enter the container

> Note:\
> `exec` is the Docker command for entering a container\
> `-it` identifies the service in the container\
> `/bin/bash` selects command-line mode (as opposed to `-d` daemon mode)

`docker exec -it mysql8.0 /bin/bash`

- Run MySQL\
  `cd /usr/bin`\
  `mysql -u root -p`

- Configure the container to start automatically

> Useful when the container already exists and you want to change its restart policy.

`docker update --restart=always mysql8.0`

#### Deploying Redis with Docker

- Pull the latest Redis image

`docker pull redis`

- Create host mount directories (for the Redis configuration file)

> A mount connects a host file or directory to a directory inside the container. Changes made on the host are reflected inside the container.\
> Start the Redis container with a configuration file.\
> `-p`: create parent directories as needed.\
> The following commands create the `conf` and `data` folders if they do not already exist.

`mkdir -p /home/dj/tmp/redis/conf && mkdir -p /home/dj/tmp/redis/data`

- Download the configuration file

> `-O` sets the local filename.

`wget -O redis.conf http://download.redis.io/redis-stable/redis.conf`

- Edit the configuration

```bash
# By default, Redis does not run as a daemon. Set this to yes to enable daemon mode.
daemonize no
# Specify the Redis listening port. The default is 6379.
port 6379
# The bound host address. Do not bind to the container's local 127.0.0.1, or Redis will be unreachable from outside the container.
bind 0.0.0.0
# The default is yes. When set to yes, only local loopback connections are allowed and other machines cannot connect.
protected-mode no
# Enable this when a password is required.
requirepass 123456
# Persistence
appendonly yes
```

- Start the Redis container

> 1. `--name`: give the container a name;\
> 2. `--privileged=true`: required when elevated permissions are enabled, otherwise access is denied;\
> 3. `--restart=always`: always start the container on boot;\
> 4. `-p 16379:6379`: expose container port 6379 as host port 16379;\
> 5. `-v`: mount a data volume;\
> 6. `/home/dj/dev/redis/conf/redis.conf:/etc/redis/redis.conf`: mount the Linux `redis.conf` at the container's Redis configuration path;\
> 7. `/home/redis/myredis/data:/data`: mount the data directory in the same way;\
> 8. `-d redis`: start Redis in the background;\
> 9. `redis-server /etc/redis/redis.conf`: start Redis with the configuration file, loading the mounted `/etc/redis/redis.conf`, which is `/home/dj/dev/redis/conf/redis.conf` on the Linux host.

```bash
docker run \
--name redis \
--privileged=true \
--restart=always \
-p 16379:6379 \
-v /home/dj/dev/redis/conf/redis.conf:/etc/redis/redis.conf \
-v /home/dj/dev/redis/data:/data \
-d redis \
redis-server /etc/redis/redis.conf
```

- Check the startup status

`docker ps -a | grep redis`

- Check the container logs

> `--since 30m` shows the container's logs from the last 30 minutes.

`docker logs --since 30m redis`

- Enter the container

Run `docker exec -it redis /bin/bash`, then `redis-cli`; or run `docker exec -it redis redis-cli` directly.

- Verify the password

`config get requirepass`\
`auth 123456`

- redis.conf configuration file

[Download](https://files-cdn.cnblogs.com/files/DJOSIMON/redis.sh?t=1667732188)

- Remove the Redis container

Stop the container first:\
`docker stop redis`

Then remove the container:\
`docker rm redis`

Finally, remove the image:\
`docker rmi redis`

#### Deploying Tomcat with Docker

- Pull the image\
  `docker pull tomcat`

- Check the concrete version behind the pulled latest image\
  `docker image inspect redis:latest | grep -i version`

- Run the Tomcat container

> If the port is already in use, you can specify the container-to-host port mapping. The first port is the externally accessible host port, and the second is the container port.\
> `--privileged=true`:\
>
> 1. With this parameter, root inside the container has real root privileges;\
> 2. Otherwise, root inside the container only has the privileges of an ordinary external user;\
> 3. A privileged container can see many host devices and can execute mounts;\
> 4. It even allows you to start a Docker container inside a Docker container.\
>    <https://blog.csdn.net/wangxuelei036/article/details/107457712>\
>    `-v /home/dj/dev/tomcat/test:/usr/local/tomcat/webapps/test` mounts a host directory into the container.

```bash
docker run \
--name tomcat \
--privileged=true \
-p 18080:8080 \
-v /home/dj/dev/tomcat/test:/usr/local/tomcat/webapps/test \
-d tomcat
```

- Visit `IP:18080`

> You may see a 404. You can copy the `bin` directory out with `docker cp tomcat:/usr/local/tomcat/bin ./` to troubleshoot.\
> The reason is that the container's `webapps` directory contains only the mounted `test` directory and nothing else, so accessing it returns an error.\
> Solutions:\
>
> 1. Enter the container with `docker exec -it tomcat /bin/bash`,\
>    switch to the Tomcat directory with `cd /usr/local/tomcat/`.\
>    You will see that `webapps` contains only `test` (and that directory is there only because we mounted it; otherwise there would be nothing).\
>    A common suggestion is to delete `webapps` and rename `webapps.dist` to `webapps`. That works,\
>    but because we mounted `test` (so the folder is in use), `webapps` cannot be deleted.\
>    Another approach is to enter the renamed `webapps.dist` directory and run `cp -rp * ../webapps/` to copy the files over. That solves the problem too.\
>    After that, `IP:18080` works normally.\
>    However, the next time you start another Tomcat you will encounter the same issue. Switching to the `tomcat 8.0.52` image solves it completely.

#### Deploying a web application

[https://blog.csdn.net/qq_32351227/article/details/78673591?spm=1001.2101.3001.6650.4&utm_medium=distribute.pc_relevant.none-task-blog-2%7Edefault%7ECTRLIST%7ERate-4-78673591-blog-123689108.pc_relevant_3mothn_strategy_recovery&depth_1-utm_source=distribute.pc_relevant.none-task-blog-2%7Edefault%7ECTRLIST%7ERate-4-78673591-blog-123689108.pc_relevant_3mothn_strategy_recovery&utm_relevant_index=9](https://blog.csdn.net/qq_32351227/article/details/78673591?spm=1001.2101.3001.6650.4&utm_medium=distribute.pc_relevant.none-task-blog-2~default~CTRLIST~Rate-4-78673591-blog-123689108.pc_relevant_3mothn_strategy_recovery&depth_1-utm_source=distribute.pc_relevant.none-task-blog-2~default~CTRLIST~Rate-4-78673591-blog-123689108.pc_relevant_3mothn_strategy_recovery&utm_relevant_index=9)\
<https://blog.csdn.net/qq_43698078/article/details/125762086>\
<https://blog.csdn.net/weixin_31569671/article/details/116877267>
