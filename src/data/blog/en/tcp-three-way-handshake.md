---
title: "TCP Three-Way Handshake and Four-Way Termination"
description: "Review the key fields in the TCP header and explain how TCP establishes a connection with a three-way handshake and terminates it with a four-way exchange."
pubDatetime: 2019-11-04T13:12:33+08:00
tags:
  - Networking
  - TCP
  - Three-Way Handshake
draft: false
ogImage: "https://static.dengjiaaa.workers.dev/posts/legacy-tcp-handshake-01.jpg"
---

![Two painted hands reaching toward each other](https://static.dengjiaaa.workers.dev/posts/legacy-tcp-handshake-01.jpg)

**References**:

- [Animation: explaining the TCP three-way handshake to an interviewer](https://blog.csdn.net/qq_36903042/article/details/102513465)
- [What interviewers want to know about the three-way handshake and four-way termination](https://mp.weixin.qq.com/s/8t_KFtrrBkFyZKPJg_y6pw)

# Three-Way Handshake

## What is TCP? [🚀](https://baike.baidu.com/item/TCP/33012)

> TCP (Transmission Control Protocol) is a connection-oriented, reliable, byte-stream transport-layer communication protocol.
>
> Put simply, it is a network communication protocol.
>
> TCP provides retransmission after timeouts, duplicate-data discard, checksums, flow control, and other mechanisms that ensure data can travel from one endpoint to the other.

## The TCP Header

![TCP header structure in English](https://static.dengjiaaa.workers.dev/posts/legacy-tcp-handshake-02.png)

![TCP segment header format in Chinese](https://static.dengjiaaa.workers.dev/posts/legacy-tcp-handshake-03.jpg)

### Source Port and Destination Port

> The Source Port is the local port.
>
> The Destination Port is the remote port.

### Sequence Numbe

> The sequence number of the first byte in the transmitted packet. The receiver uses this number to acknowledge data and preserve the position of segmented data within the original packet.

### Acknowledgment Numbe

> The acknowledgment sequence number. It is primarily used to handle packet loss.

### TCP Flags

```text
Flags: 6 bits
 URG means the Urgent Pointer field is meaningful
 ACK means the Acknowledgment Number field is meaningful
 PSH requests a push operation
 RST resets the TCP connection
 SYN indicates a SYN packet (used when establishing a TCP connection)
 FIN indicates that there is no more data to send (used when closing a TCP connection)
```

_**Note:**_

**ACK**: This flag indicates that the acknowledgment field is valid, meaning the TCP acknowledgment number described above is included in the TCP packet. It has two values: 0 and 1. A value of 1 means the acknowledgment field is valid; otherwise, it is 0.

**SYN**: This flag represents a synchronization sequence number and marks the first packet sent during the TCP handshake.

**FIN**: This flag indicates that the sender has reached the end of its data, meaning both sides have finished transmitting and there is no more data to send. After a TCP packet with the FIN flag is sent, the connection is closed. Packets carrying this flag are also often used for port scanning.

### Window Size

Also called the sliding-window size. The sliding window is used for flow control.

### Checksum

The checksum.

### Urgent Pointers

The urgent pointer.

## The TCP Three-Way Handshake

![TCP three-way handshake diagram](https://static.dengjiaaa.workers.dev/posts/legacy-tcp-handshake-04.png)

**Initial state**: the client is in the `closed` state, and the server is in the `listen` state.

**First handshake**: the client sends a SYN packet to the server and specifies its initial sequence number, `ISN(c)`. After sending it, the client enters the `SYN_Send` state.

**Second handshake**: after receiving the client's SYN packet, if the server agrees to establish the connection, it replies with its own SYN packet and specifies its initial sequence number, `ISN(s)`. The server sends `SYN(server)` and `SYN(client)+1 (ACK)`, indicating that it received the client's SYN packet. The server is now in the `SYN_Recive` state.

**Third handshake**: after receiving the server's ACK packet, the client sends a `SYN(server)+1 (ACK)` packet in response, indicating that it received the server's `SYN+ACK` packet. The client is now in the `established` state.

**Finally**: after the server receives the client's ACK packet, the server also enters the `established` state.

## Why Do We Need a Three-Way Handshake? (What It Accomplishes)

> 1. Confirm that both sides can receive and send data correctly.
>
> 2. Specify each side's initial sequence number in preparation for reliable delivery.
>
> 3. For HTTPS, the three-way handshake is also when digital certificates are verified and encryption keys are generated.

# Four-Way Termination

**First wave**: the client sends a FIN packet with a specified sequence number. The client is now in the `CLOSED_WAIT1` state.

**Second step**: after receiving the FIN, the server sends an ACK packet and sets the acknowledgment number to the client's sequence number plus 1, indicating that it received the client's packet. The server is now in the `CLOSE_WAIT2` state.

**Third wave**: if the server also wants to close the connection, it sends a FIN packet with a specified sequence number, just as the client did in the first wave. The server is now in the `LAST_ACK` state.

**Fourth wave**: after receiving the FIN, the client also sends an ACK packet and sets its acknowledgment number to the server's sequence number plus 1. The client is now in the `TIME_WAIT` state. It must wait for a period of time to ensure that the server receives its ACK packet before entering the `CLOSED` state.

5. After the server receives the ACK packet, it closes the connection and enters the `CLOSED` state.
