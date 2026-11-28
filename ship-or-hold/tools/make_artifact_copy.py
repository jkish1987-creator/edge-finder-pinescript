#!/usr/bin/env python3
"""Make the copy of ship-or-hold.html that a Claude artifact expects.

A Claude artifact supplies its own outer page (doctype, head, body), so this strips those
wrapper tags and the head-only tags, and keeps the title, the styles, the markup and the
scripts exactly as they are. Nothing else changes.

Usage:  python3 make_artifact_copy.py ship-or-hold.html out.html
"""
import re, sys

src, dst = sys.argv[1], sys.argv[2]
html = open(src, encoding="utf-8").read()
head = re.search(r"<head>(.*?)</head>", html, re.S).group(1)
body = re.search(r"<body>(.*)</body>", html, re.S).group(1)
title = re.search(r"<title>.*?</title>", head, re.S).group(0)
style = re.search(r"<style>.*?</style>", head, re.S).group(0)
out = title + '\n<meta name="claude:viewport-fit-sides" content="cover">\n' + style + "\n" + body.strip("\n") + "\n"
open(dst, "w", encoding="utf-8").write(out)
print("wrote %s (%d bytes)" % (dst, len(out.encode("utf-8"))))
