---
date : "2026-03-01 11:13:00+08:00"
title : "两口 200G 的 CX7 做完 bond，怎么还是 200G？"
categories : ["技术文章"]
tags : ["linux", "bonding", "排障"]
toc : true
description: "Anolis OS 8.9 下 ConnectX-7 双口做 802.3ad 聚合，冷启动只有一个口加入。记录一下从抓 LACP 报文到修改 bonding.ko 的过程。"
---

### 现象

一块双口的 CX7 网卡，每个口都是 200G，做完 `bond` 后看了一下速率，还是 200G。

比较有意思的是，手工把网口重新拉起来，有时候又能看到 400G。重启一下机器，得，还是 200G。

先把当时的环境记录一下，后面折腾了半天，跟这个内核版本有关系。

- 系统 Anolis OS 8.9，内核 `5.10.134-16.3.an8.x86_64`
- 网卡 NVIDIA ConnectX-7，固件 `28.39.1002`
- 驱动 `mlx5_core`，MLNX_OFED_LINUX-24.10-2.1.8.0
- `ens6f0np0`、`ens6f1np1` 两个口做 `802.3ad`，聚合口为 `bond3`

### 两个口都起来了

先分别看一下两个物理口。

```shell
for i in ens6f0np0 ens6f1np1; do
    echo "--- $i"
    ethtool "$i" | grep -E 'Speed|Duplex|Link detected'
    ethtool -S "$i" | grep -E 'rx_crc_errors_phy|rx_symbol_err_phy|rx_pcs_symbol_err_phy|rx_discards_phy|tx_discards_phy'
done
```

两个口都是 `200000Mb/s`，全双工，`Link detected: yes`，上面几个错误和丢包计数也都是 0。

再看一下 `bond3`。

```shell
ethtool bond3 | grep Speed
cat /proc/net/bonding/bond3
```

摘几行出来。

```text
Speed: 200000Mb/s

Active Aggregator Info:
        Number of ports: 1
```

两个口的 `MII Status` 都是 `up`，怎么到了 `Active Aggregator` 下面就只剩下一个口了？

往下翻，发现其中一个口已经在收发数据了，另外一个口的 Partner MAC 全是 0，还有 `Churn`。再看 `mlx5` 的启动日志，明明还出现过 `active ports: 1, 2`，过了一会儿又只剩一个了。

### 交换机没有发 LACP 报文？

开两个窗口，分别在两个口上抓包。

```shell
tcpdump -Q in -nn -e -vv -i ens6f0np0 'ether proto 0x8809'
tcpdump -Q in -nn -e -vv -i ens6f1np1 'ether proto 0x8809'
```

结果两个口都能收到交换机发过来的 LACP 报文，对端的 `System ID` 和 `Key` 也一致。一个口已经是 `Synchronization`、`Collecting`、`Distributing`，另外一个口一直处于 `Default` 状态。

也就是说，刚才看到 Partner MAC 全是 0 的那个口，抓包一样能看到对端发过来的报文。

考虑到手工重新拉一下网口偶尔能好，就想让网口晚一点加入聚合，看看有没有用。前前后后折腾了下面几个参数。

```text
mode=802.3ad
lacp_rate=fast
updelay=3200
ad_select=count
xmit_hash_policy=layer3+4
miimon=80
```

参数都生效了，重启，问题依旧。

### 这个 0 是哪里来的

把这次启动的内核日志翻了一下。

```shell
journalctl -b -k --no-pager | grep -E 'bond3|802.3ad|mlx5'
```

```text
bond3: (slave ens6f0np0): unknown ethtool speed (200000) for port 1 (set it to 0)
bond3: (slave ens6f0np0): speed changed to 0 on port 1
bond3: (slave ens6f1np1): speed changed to 0 on port 2
```

`200000` 都打印出来了，怎么还 `unknown`，顺手又给我置成了 0？

下载对应版本的[内核源码包](https://mirrors.openanolis.cn/anolis/8.8/kernel-5.10/source/Packages/kernel-5.10.134-16.3.an8.src.rpm)，搜一下这句日志，找到了 `drivers/net/bonding/bond_3ad.c`。

```shell
grep -nE 'unknown ethtool speed|speed changed to 0|SPEED_100000|SPEED_200000' \
    drivers/net/bonding/bond_3ad.c
```

`mlx5_core` 报上来的速率是对的。到了 `__get_link_speed()` 里面，还要把这个值转换成 `bonding` 自己定义的枚举。翻到最后，只有 `case SPEED_100000`，再往下就是 `default` 了。200G 的口走到这里，打个日志，返回 0。

再搜第二句日志，找到了 `ad_update_actor_keys()`。里面有这么一行。

```c
port->actor_admin_port_key |= (speed << 1) | duplex;
```

原来这个速率还要拿来算 LACP 的 `Actor Key`。再往下看，`speed` 为 0 的时候打印的就是上面那句 `speed changed to 0`，后面速率变化时重新启动 LACP 状态机的分支也就走不到了。

这下两个地方对上了。用 `ethtool` 看物理口是 200G，到了 `bonding` 的 802.3ad 代码里面却成了 0。前面把 `updelay` 调得再大，等来的还是个 200000，照样走 `default`。

### 解决问题

Linux 上游已经有一个[支持 200G 的补丁](https://github.com/torvalds/linux/commit/ab73447c38e4f335279d56bd5e688ce601092f50)。我这里用的这个版本没有，给 `bond_3ad.c` 补了三处。

```c
/* enum ad_link_speed_type 里加上 200G */
AD_LINK_SPEED_200000MBPS,

/* __get_link_speed() 里面做转换 */
case SPEED_200000:
    speed = AD_LINK_SPEED_200000MBPS;
    break;

/* __get_agg_bandwidth() 里面计算聚合带宽 */
case AD_LINK_SPEED_200000MBPS:
    bandwidth = nports * 200000;
    break;
```

#### 单独编译 bonding.ko

把当时用到的几个命令记一下，省得下次再找。

```shell
uname -r
rpm -q kernel-devel-$(uname -r)
readlink -f /lib/modules/$(uname -r)/build

rpmdev-setuptree
rpm -ivh kernel-5.10.134-16.3.an8.src.rpm
rpmbuild -bp ~/rpmbuild/SPECS/kernel.spec --target=x86_64
find ~/rpmbuild/BUILD -path '*/drivers/net/bonding/bond_3ad.c'
```

进到上面找到的内核源码根目录，改完 `bond_3ad.c`，只编译 `bonding` 这部分。

```shell
KVER=$(uname -r)
cp "/boot/config-$KVER" .config
cp "/usr/src/kernels/$KVER/Module.symvers" .
make olddefconfig
make prepare
make modules_prepare
make -s kernelrelease
make -j"$(nproc)" M=drivers/net/bonding modules
modinfo -F vermagic drivers/net/bonding/bonding.ko
```

> 这次编出来的模块能加载，不过 `vermagic` 里只有 `5.10.134`，少了发行版后缀。我这个模块也没有签名。换台机器不要直接拿这个文件去用，先核对内核版本、配置、`Module.symvers` 和签名要求。能用发行版已经修复的内核就省事多了。

#### 还有一个 initramfs

这次要解决的是机器一起来就少一个口，所以还得看一下启动时用的是哪个模块。

先确认带外控制台能用，备份好原来的模块和 `initramfs`。我把新模块放到了 `/lib/modules/$KVER/updates/` 下面，保留了系统自带的那份。在维护窗口执行 `depmod`，再用 `dracut` 重新生成 `initramfs`。

```shell
depmod -a "$KVER"
modinfo -n bonding
dracut -f "/boot/initramfs-$KVER.img" "$KVER"
lsinitrd "/boot/initramfs-$KVER.img" | grep 'updates/bonding.ko'
```

后来把这几步封装成了一个 RPM，限定内核版本，碰到开启 Secure Boot 或者强制模块签名的机器就直接退出。卸载的时候把新模块移走，再跑一遍 `depmod` 和 `dracut`，下次启动就用回系统自带的模块了。

### 再重启看一下

这次冷启动后没有手工动网口，直接看结果。

```shell
modinfo -n bonding
modinfo -F srcversion bonding
cat /sys/module/bonding/srcversion
ethtool bond3 | grep Speed
grep -E 'Number of ports|Actor Churn State|Partner Churn State' /proc/net/bonding/bond3
```

```text
Speed: 400000Mb/s
        Number of ports: 2
Actor Churn State: none
Partner Churn State: none
Actor Churn State: none
Partner Churn State: none
```

两个口都进了同一个聚合组，都能收发数据了。连续看了几次，一直是 400G，启动日志里面那两句报错也没有再出现。

这里的 400G 是两个口加起来的速率，单条 TCP 连接能跑多少是另外一回事。要验证实际流量，还得做多流双向测试，再分别断开、恢复一条链路看一下。

折腾了半天，下次再碰到类似的问题，我会先看这两行。

```shell
grep 'Number of ports' /proc/net/bonding/bond3
journalctl -b -k | grep 'unknown ethtool speed'
```

第一行看少了几个口，第二行看看这个内核认不认识我这块网卡的速率。
