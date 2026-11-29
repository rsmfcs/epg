# -*- coding: utf-8 -*-
"""
迷你 EPG 构建脚本
- 数据源（社区维护，每日更新）:
    1. https://live.fanmingming.cn/e.xml   (7天历史+明天, 主源)
    2. https://epg.112114.xyz/pp.xml.gz    (仅今天, 用于补充频道)
- 按 channels.txt 里的频道 id 裁剪合并, gzip 压缩, 控制在 300KB 左右
- 输出: epg.xml / epg.xml.gz
- 可选: 环境变量 M3U_URLS="http://a.m3u,http://b.m3u" 会提取其中的 tvg-id 并入 channels.txt
"""
import gzip, os, re, sys, urllib.request

BASE = os.path.dirname(os.path.abspath(__file__))
UA = {'User-Agent': 'Mozilla/5.0 (epg-builder)'}
SRC_FAN = 'https://live.fanmingming.cn/e.xml'
SRC_PP = 'https://epg.112114.xyz/pp.xml.gz'


def fetch(url):
    req = urllib.request.Request(url, headers=UA)
    data = urllib.request.urlopen(req, timeout=60).read()
    if data[:2] == b'\x1f\x8b':
        data = gzip.decompress(data)
    return data.decode('utf-8', 'ignore')


def update_channels():
    """若设置了 M3U_URLS, 从直播源里提取 tvg-id 并入 channels.txt"""
    urls = os.environ.get('M3U_URLS', '').strip()
    if not urls:
        return
    path = os.path.join(BASE, 'channels.txt')
    ids = set(open(path, encoding='utf-8').read().split())
    for u in urls.split(','):
        try:
            ids |= set(re.findall(r'tvg-id="([^"]*)"', fetch(u.strip())))
        except Exception as e:
            print(f'[warn] M3U 拉取失败 {u}: {e}')
    ids.discard('')
    open(path, 'w', encoding='utf-8').write('\n'.join(sorted(ids)) + '\n')
    print(f'channels.txt 更新: {len(ids)} 个频道')


def build():
    want = set(open(os.path.join(BASE, 'channels.txt'), encoding='utf-8').read().split())
    want.discard('')
    print(f'目标频道: {len(want)}')

    fan = fetch(SRC_FAN)
    print(f'fanmingming: {len(fan)//1024}KB')

    keep = {c for c in re.findall(r'<channel id="([^"]+)">', fan) if c in want}
    parts = ['<?xml version="1.0" encoding="UTF-8"?>', '<tv>']
    for m in re.finditer(r'<channel id="([^"]+)">.*?</channel>', fan, re.S):
        if m.group(1) in keep:
            parts.append(m.group(0))
    for m in re.finditer(r'<programme channel="([^"]+)"[^>]*>.*?</programme>', fan, re.S):
        if m.group(1) in keep:
            parts.append(m.group(0))

    pp = fetch(SRC_PP)
    extra = (set(re.findall(r'channel id="([^"]+)"', pp)) & want) - keep
    n = 0
    for m in re.finditer(r'<channel id="([^"]+)">.*?</channel>', pp, re.S):
        if m.group(1) in extra:
            parts.append(m.group(0))
    for m in re.finditer(r'<programme channel="([^"]+)"[^>]*>.*?</programme>', pp, re.S):
        if m.group(1) in extra:
            parts.append(m.group(0)); n += 1
    parts.append('</tv>')

    xml = ''.join(parts)
    open(os.path.join(BASE, 'epg.xml'), 'w', encoding='utf-8').write(xml)
    data = xml.encode('utf-8')
    gzip.open(os.path.join(BASE, 'epg.xml.gz'), 'wb', compresslevel=9).write(data)

    dates = sorted(set(re.findall(r'start="(\d{8})', xml)))
    print(f'完成: 频道 {len(keep)} (+pp补 {len(extra)}) | 节目 {xml.count("<programme")} 条')
    print(f'日期覆盖: {dates[0]} ~ {dates[-1]}')
    print(f'epg.xml: {len(data)//1024}KB | epg.xml.gz: {os.path.getsize(os.path.join(BASE, "epg.xml.gz"))//1024}KB')
    if len(dates) < 3:
        sys.exit('::error::日期覆盖不足3天, 源数据异常, 保留旧文件')
    # 校验失败则不覆盖旧文件
    if os.path.getsize(os.path.join(BASE, 'epg.xml.gz')) < 50 * 1024:
        sys.exit('::error::产物过小, 源数据异常, 保留旧文件')


if __name__ == '__main__':
    update_channels()
    build()
