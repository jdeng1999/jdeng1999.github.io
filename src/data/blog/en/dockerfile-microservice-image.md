---
title: "Building a Microservice Image with Dockerfile"
description: "Package a Spring microservice JAR with Maven, build a Docker image with a Dockerfile, run the container, and verify that the service is reachable from outside Docker."
pubDatetime: 2021-06-16T00:00:00+08:00
tags:
  - Docker
  - Maven
  - Spring Cloud
draft: false
---

### Packaging a microservice as a JAR

Add the Maven packaging plugin to the microservice POM:

```xml
<!-- For a microservice project, you only need to add the following plugin to the parent POM; all child projects can use it. (Remember to refresh after adding it.) -->
<build>
    <finalName>${artifactId}</finalName>
    <plugins>
        <plugin>
            <groupId>org.springframework.boot</groupId>
            <artifactId>spring-boot-maven-plugin</artifactId>
            <configuration>
                <fork>true</fork><!-- Without this configuration, devtools will not take effect -->
                <addResources>true</addResources>
            </configuration>
            <executions>
                <execution>
                    <goals>
                        <goal>repackage</goal>
                    </goals>
                </execution>
            </executions>
        </plugin>
    </plugins>
</build>

# In a terminal, enter the microservice root directory and run the packaging command:
mvn clean package -D maven.test.skip=true

# Upload the microservice JAR to Linux
```

### The Dockerfile

Create a Dockerfile in the same directory as the JAR file.

```dockerfile
FROM openjdk:8-jdk-alpine
ARG JAR_FILE
COPY ${JAR_FILE} app.jar
EXPOSE 7001
ENTRYPOINT ["java","-jar","/app.jar"]
```

### Building the microservice image

Go to the directory containing the Dockerfile and run:

```bash
docker build --build-arg JAR_FILE=cloud-eureka-server-7001.jar -t eureka7001:v2 .
```

- `--build-arg`: assigns a value to a build argument;
- `JAR_FILE`: the argument name;
- `-t`: sets the image name;
- `.`: specifies where to find the Dockerfile.

If everything succeeds, the terminal prints output like this:

```bash
[root@dj-virtual-machine docker]# docker build --build-arg JAR_FILE=cloud-eureka-server-7001.jar -t eureka7001:v1 .
Sending build context to Docker daemon  51.12MB
Step 1/5 : FROM openjdk:8-jdk-alpine
 ---> a3562aa0b991
Step 2/5 : ARG JAR_FILE
 ---> Using cache
 ---> 813362ca3f44
Step 3/5 : COPY ${JAR_FILE} app.jar
 ---> cc56edd858ec
Step 4/5 : EXPOSE 7001
 ---> Running in d792548cebc7
Removing intermediate container d792548cebc7
 ---> 3cc3a443c23a
Step 5/5 : ENTRYPOINT ["java","-jar","app.jar"]
 ---> Running in cafd1279f3b7
Removing intermediate container cafd1279f3b7
 ---> 1ba74a977b41
Successfully built 1ba74a977b41
Successfully tagged eureka7001:v1
[root@dj-virtual-machine docker]#
```

Check whether the image was built:

```bash
[root@dj-virtual-machine docker]# docker images
REPOSITORY                      TAG                             IMAGE ID       CREATED          SIZE
eureka7001                      v1                              1ba74a977b41   12 minutes ago   156MB
```

Check that the image can run:

```bash
[root@dj-virtual-machine docker]# docker run -dit --name eureka -p 7001:7001 eureka7001:v1
7818d6bc569c07a41c463da9c13d6b4b55da0083d67e5fbd16b06435183b6027
```

- `-d`: run the container in the background and return the container ID;
- `-i`: run the container in interactive mode, usually together with `-t`;
- `-t`: allocate a pseudo-terminal, usually together with `-i`;
- `--name`: assign a name to the container;
- `-p`: map ports. The container's internal port is mapped to a host port.

```bash
[root@dj-virtual-machine docker]# docker ps
CONTAINER ID   IMAGE                                COMMAND                  CREATED              STATUS                             PORTS                                       NAMES
7818d6bc569c   eureka7001:v1                        "java -jar app.jar"      About a minute ago   Up About a minute                  0.0.0.0:7001->7001/tcp, :::7001->7001/tcp   eureka

# View the container logs
[root@dj-virtual-machine docker]# docker logs -f 7818d6bc569c
```

### Accessing the microservice externally

Open a browser on Windows and visit <http://centos7:7001/> or <http://192.168.8.150:7001/>.

The microservice has started successfully.
