---
title: "TCP三次握手和四次挥手"
description: "梳理 TCP 报文头中的关键字段，并说明三次握手建立连接、四次挥手断开连接的过程与原因。"
pubDatetime: 2019-11-04T13:12:33+08:00
tags:
  - 计网
  - TCP
  - 三次握手
draft: false
ogImage: "https://static.dengjiaaa.workers.dev/posts/legacy-tcp-handshake-01.jpg"
---

![两只伸向彼此的手](https://static.dengjiaaa.workers.dev/posts/legacy-tcp-handshake-01.jpg)

**参考**：

- [动画：用动画给面试官解释 TCP 三次握手过程](https://blog.csdn.net/qq_36903042/article/details/102513465)
- [关于三次握手与四次挥手面试官想考我们什么？](https://mp.weixin.qq.com/s/8t_KFtrrBkFyZKPJg_y6pw)

# 三次握手

## TCP是什么？ [🚀](https://baike.baidu.com/item/TCP/33012)

> TCP（Transmission Control Protocol，传输控制协议）是一种面向连接的、可靠的、基于字节流的传输层通信协议。
>
> 简单通俗地说，就是网络通讯协议。
>
> TCP 提供超时重发、丢弃重复数据、检验数据、流量控制等功能，保证数据能从一端传到另一端。

## TCP 头部报文

![TCP 头部报文结构（英文）](https://static.dengjiaaa.workers.dev/posts/legacy-tcp-handshake-02.png)

![TCP 报文段首部格式（中文）](https://static.dengjiaaa.workers.dev/posts/legacy-tcp-handshake-03.jpg)

### Source Port 和 Destination Port

> Source Port 是【源端口】，指本地端口。
>
> Destination Port 是【目的端口】，指远程端口。

### Sequence Numbe

> 发送数据包中的第一个字节的序列号。接收端根据这个编号进行确认，保证分割的数据段在原始数据包中的位置。

### Acknowledgment Numbe

> 确认序列号，主要用来解决丢包问题。

### TCP Flag

```text
标志位：6位
 URG表示Urgent Pointer字段有意义
 ACK表示Acknowledgment Number字段有意义
 PSH表示Push功能
 RST表示复位TCP连接
 SYN表示SYN报文（在建立TCP连接的时候使用）
 FIN表示没有数据需要发送了（在关闭TCP连接的时候使用）
```

_**需注意：**_

**ACK**：此标志表示「应答域有效」，也就是说前面所说的 TCP 应答号将会包含在 TCP 数据包中；有两个取值：0 和 1，为 1 的时候表示应答域有效，反之为 0。

**SYN**：表示「同步序列号」，是 TCP 握手发送的第一个数据包。

**FIN**：表示发送端已经达到数据末尾，也就是说双方的数据传送完成，没有数据可以传送了。发送 FIN 标志位的 TCP 数据包后，连接将被断开。这个标志的数据包也经常被用于进行端口扫描。

### Window size

称为滑动窗口大小。所说的滑动窗口，用来进行流量控制。

### Checksum

校验和。

### Urgent Pointers

紧急指针。

## TCP 三次握手过程

![TCP 三次握手示意图](https://static.dengjiaaa.workers.dev/posts/legacy-tcp-handshake-04.png)

**初始状态**：客户端处于 `closed` 状态，服务端处于 `listen` 状态。

**第一次握手**：客户端给服务端发送一个 SYN 报文，并指明客户端的初始序列号 `ISN(c)`。发送完之后客户端处于 `SYN_Send` 状态。

**第二次握手**：服务端收到客户端的 SYN 报文之后，如果同意连接，会以自己的 SYN 报文作为应答，并指明自己的初始化序列号 `ISN(s)`。服务端将发送报文：`SYN(服务端)` 和 `SYN(客户端)+1 (ACK)`，表示已经收到了客户端的 SYN 报文。此时服务器处于 `SYN_Recive` 状态。

**第三次握手**：客户端收到服务端的 ACK 报文之后，会发送一个 `SYN(服务端)+1 (ACK)` 报文作为应答，表示已经收到了服务端的 `SYN+ACK` 报文。此时客户端处于 `established` 状态。

**最后**：服务器收到客户端的 ACK 报文之后，服务端也进入 `established` 状态。

## 为什么进行三次握手？（三次握手的作用）

> 1、确认双方的接收能力与发送能力是否正常。
>
> 2、指定自己的初始化序列号，为后面的可靠传送做准备。
>
> 3、如果是 HTTPS 协议的话，三次握手这个过程还会进行数字证书的验证以及加密密钥的生成。

# 四次挥手

**第一次挥手**：客户端发送一个 FIN 报文，报文中会指定一个序列号。此时客户端处于 `CLOSED_WAIT1` 状态。

**第二次握手**：服务端收到 FIN 之后，会发送 ACK 报文，且把客户端的序列号值加 1 作为 ACK 报文的序列号值，表明已经收到客户端的报文了。此时服务端处于 `CLOSE_WAIT2` 状态。

**第三次挥手**：如果服务端也想断开连接了，和客户端的第一次挥手一样，发给 FIN 报文，且指定一个序列号。此时服务端处于 `LAST_ACK` 状态。

**第四次挥手**：客户端收到 FIN 之后，同样发送一个 ACK 报文作为应答，且把服务端的序列号值加 1 作为自己 ACK 报文的序列号值。此时客户端处于 `TIME_WAIT` 状态，需要过一阵子以确保服务端收到自己的 ACK 报文之后才会进入 `CLOSED` 状态。

5、服务端收到 ACK 报文之后，就关闭连接，处于 `CLOSED` 状态。
