$ErrorActionPreference = 'Stop'

$code = @"
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;

public class RigBodyMatter
{
    static bool[] FloodExterior(bool[] cand, int w, int h)
    {
        bool[] vis = new bool[w * h];
        int[] q = new int[w * h];
        int head = 0, tail = 0;
        Action<int, int> push = (x, y) => {
            int idx = y * w + x;
            if (cand[idx] && !vis[idx]) { vis[idx] = true; q[tail++] = idx; }
        };
        for (int x = 0; x < w; x++) { push(x, 0); push(x, h - 1); }
        for (int y = 0; y < h; y++) { push(0, y); push(w - 1, y); }
        while (head < tail)
        {
            int idx = q[head++];
            int x = idx % w, y = idx / w;
            if (y > 0) push(x, y - 1);
            if (y + 1 < h) push(x, y + 1);
            if (x > 0) push(x - 1, y);
            if (x + 1 < w) push(x + 1, y);
        }
        return vis;
    }

    static void RemoveEnclosedPureWhiteGaps(byte[] px, bool[] isBg, int w, int h)
    {
        bool[] pure = new bool[w * h];
        for (int i = 0; i < w * h; i++)
        {
            if (isBg[i]) continue;
            int o = i * 4;
            int b = px[o], g = px[o + 1], r = px[o + 2];
            int mn = Math.Min(r, Math.Min(g, b));
            int mx = Math.Max(r, Math.Max(g, b));
            if (mn >= 251 && (mx - mn) <= 4) pure[i] = true;
        }
        bool[] seen = new bool[w * h];
        int[] q = new int[w * h];
        for (int start = 0; start < w * h; start++)
        {
            if (!pure[start] || seen[start]) continue;
            int head = 0, tail = 0;
            seen[start] = true;
            q[tail++] = start;
            int borderCount = 0, darkBorder = 0;
            while (head < tail)
            {
                int idx = q[head++];
                int x = idx % w, y = idx / w;
                int[] nx = { x - 1, x + 1, x, x };
                int[] ny = { y, y, y - 1, y + 1 };
                for (int k = 0; k < 4; k++)
                {
                    int xx = nx[k], yy = ny[k];
                    if (xx < 0 || xx >= w || yy < 0 || yy >= h) continue;
                    int ni = yy * w + xx;
                    if (pure[ni])
                    {
                        if (!seen[ni]) { seen[ni] = true; q[tail++] = ni; }
                    }
                    else if (!isBg[ni])
                    {
                        borderCount++;
                        int no = ni * 4;
                        double lum = 0.299 * px[no + 2] + 0.587 * px[no + 1] + 0.114 * px[no];
                        if (lum < 220.0) darkBorder++;
                    }
                }
            }
            // Enclosed pure-white background gaps (between hair strands, arms, legs)
            // are sizable and bordered predominantly by crisp anime lineart rather than bright white fabric.
            if (tail >= 30 && borderCount > 0 && (double)darkBorder / borderCount >= 0.48)
            {
                for (int i = 0; i < tail; i++) isBg[q[i]] = true;
                // Also absorb 1px near-white halo inside that enclosed gap
                for (int i = 0; i < tail; i++)
                {
                    int idx = q[i], x = idx % w, y = idx / w;
                    for (int dy = -1; dy <= 1; dy++)
                    {
                        int yy = y + dy;
                        if (yy < 0 || yy >= h) continue;
                        for (int dx = -1; dx <= 1; dx++)
                        {
                            int xx = x + dx;
                            if (xx < 0 || xx >= w) continue;
                            int ni = yy * w + xx;
                            if (isBg[ni]) continue;
                            int no = ni * 4;
                            int mn = Math.Min(px[no + 2], Math.Min(px[no + 1], px[no]));
                            int mx = Math.Max(px[no + 2], Math.Max(px[no + 1], px[no]));
                            if (mn >= 244 && (mx - mn) <= 12) isBg[ni] = true;
                        }
                    }
                }
            }
        }
    }

    static int[] DistanceToBg(bool[] isBg, int w, int h, int maxDist)
    {
        int[] dist = new int[w * h];
        for (int i = 0; i < dist.Length; i++) dist[i] = isBg[i] ? 0 : 99;
        for (int step = 1; step <= maxDist; step++)
        {
            for (int y = 0; y < h; y++)
            {
                int y0 = Math.Max(0, y - 1), y1 = Math.Min(h - 1, y + 1);
                for (int x = 0; x < w; x++)
                {
                    int idx = y * w + x;
                    if (dist[idx] != 99) continue;
                    bool touch = false;
                    for (int ny = y0; ny <= y1 && !touch; ny++)
                        for (int nx = Math.Max(0, x - 1); nx <= Math.Min(w - 1, x + 1); nx++)
                            if (dist[ny * w + nx] == step - 1) { touch = true; break; }
                    if (touch) dist[idx] = step;
                }
            }
        }
        return dist;
    }

    public static string ProcessOne(string srcPath, string dstPath, int targetHeight)
    {
        Bitmap srcLoaded = new Bitmap(srcPath);
        int w = srcLoaded.Width, h = srcLoaded.Height;
        Bitmap bmp = new Bitmap(w, h, PixelFormat.Format32bppArgb);
        using (Graphics g = Graphics.FromImage(bmp))
            g.DrawImage(srcLoaded, 0, 0, w, h);
        srcLoaded.Dispose();

        Rectangle rect = new Rectangle(0, 0, w, h);
        BitmapData data = bmp.LockBits(rect, ImageLockMode.ReadWrite, PixelFormat.Format32bppArgb);
        byte[] px = new byte[Math.Abs(data.Stride) * h];
        Marshal.Copy(data.Scan0, px, 0, px.Length);

        bool[] cand = new bool[w * h];
        for (int i = 0; i < w * h; i++)
        {
            int o = i * 4;
            int b = px[o], g = px[o + 1], r = px[o + 2];
            int mn = Math.Min(r, Math.Min(g, b));
            int mx = Math.Max(r, Math.Max(g, b));
            if (mn >= 238 && (mx - mn) <= 18) cand[i] = true;
        }
        bool[] isBg = FloodExterior(cand, w, h);
        RemoveEnclosedPureWhiteGaps(px, isBg, w, h);

        int[] dist = DistanceToBg(isBg, w, h, 3);
        for (int i = 0; i < w * h; i++)
        {
            int o = i * 4;
            if (isBg[i])
            {
                px[o] = px[o + 1] = px[o + 2] = px[o + 3] = 0;
                continue;
            }
            int d = dist[i];
            if (d >= 1 && d <= 2)
            {
                int b = px[o], g = px[o + 1], r = px[o + 2];
                int mn = Math.Min(r, Math.Min(g, b));
                int mx = Math.Max(r, Math.Max(g, b));
                int sat = mx - mn;
                double lum = 0.299 * r + 0.587 * g + 0.114 * b;
                double whiteBlend = d == 1 ? 188.0 : 225.0;
                if (mn > whiteBlend && sat < 45)
                {
                    double a = (255.0 - lum) / (255.0 - whiteBlend);
                    if (sat > 12) a = Math.Min(1.0, a + (sat - 12) / 55.0);
                    a = Math.Max(0.0, Math.Min(1.0, a));
                    if (a < 0.04)
                    {
                        px[o] = px[o + 1] = px[o + 2] = px[o + 3] = 0;
                    }
                    else
                    {
                        // Decontaminate white background matte from RGB
                        double invA = 1.0 / Math.Max(a, 0.18);
                        int nr = (int)Math.Round(Math.Max(0.0, Math.Min(255.0, (r - (1.0 - a) * 255.0) * invA)));
                        int ng = (int)Math.Round(Math.Max(0.0, Math.Min(255.0, (g - (1.0 - a) * 255.0) * invA)));
                        int nb = (int)Math.Round(Math.Max(0.0, Math.Min(255.0, (b - (1.0 - a) * 255.0) * invA)));
                        px[o] = (byte)nb; px[o + 1] = (byte)ng; px[o + 2] = (byte)nr;
                        px[o + 3] = (byte)Math.Round(a * 255.0);
                    }
                }
            }
        }
        Marshal.Copy(px, 0, data.Scan0, px.Length);
        bmp.UnlockBits(data);

        // Find tight bounding box
        int minX = w, minY = h, maxX = -1, maxY = -1;
        for (int y = 0; y < h; y++)
            for (int x = 0; x < w; x++)
                if (px[(y * w + x) * 4 + 3] >= 24)
                {
                    if (x < minX) minX = x;
                    if (x > maxX) maxX = x;
                    if (y < minY) minY = y;
                    if (y > maxY) maxY = y;
                }
        int cw = maxX - minX + 1, ch = maxY - minY + 1;

        // Compute horizontal midpoint of the lowest 4.5% (boots/heels)
        int footBandTop = maxY - Math.Max(4, (int)Math.Round(ch * 0.045));
        int fMinX = w, fMaxX = -1;
        for (int y = footBandTop; y <= maxY; y++)
            for (int x = minX; x <= maxX; x++)
                if (px[(y * w + x) * 4 + 3] >= 48)
                {
                    if (x < fMinX) fMinX = x;
                    if (x > fMaxX) fMaxX = x;
                }
        double footRelX = ((fMinX + fMaxX) * 0.5 - minX) / cw;

        double scale = (double)targetHeight / ch;
        int scaledW = (int)Math.Round(cw * scale);
        int scaledH = targetHeight;
        int padY = 16; // Matches battle-pixi.js line 804: footY = 1 - 16/h
        double scaledFootX = footRelX * scaledW;
        int halfW = (int)Math.Ceiling(Math.Max(scaledFootX, scaledW - scaledFootX)) + 16;
        int outW = halfW * 2;
        int outH = scaledH + padY * 2;
        int drawX = (int)Math.Round(halfW - scaledFootX);

        Bitmap outBmp = new Bitmap(outW, outH, PixelFormat.Format32bppArgb);
        using (Graphics g = Graphics.FromImage(outBmp))
        {
            g.Clear(Color.Transparent);
            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
            g.SmoothingMode = SmoothingMode.HighQuality;
            g.PixelOffsetMode = PixelOffsetMode.HighQuality;
            g.CompositingQuality = CompositingQuality.HighQuality;
            g.DrawImage(bmp,
                new Rectangle(drawX, padY, scaledW, scaledH),
                new Rectangle(minX, minY, cw, ch),
                GraphicsUnit.Pixel);
        }
        bmp.Dispose();

        Directory.CreateDirectory(Path.GetDirectoryName(dstPath));
        outBmp.Save(dstPath, ImageFormat.Png);
        outBmp.Dispose();
        return string.Format("{0}x{1} (crop {2}x{3}, footRelX={4:F3})", outW, outH, cw, ch, footRelX);
    }

    public static void BuildPreview(string[] pngPaths, string[] labels, string outPath)
    {
        int cellW = 360, cellH = 540, n = pngPaths.Length;
        Bitmap sheet = new Bitmap(cellW * n, cellH, PixelFormat.Format32bppArgb);
        using (Graphics g = Graphics.FromImage(sheet))
        {
            g.Clear(Color.FromArgb(255, 13, 16, 36));
            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
            using (Pen guide = new Pen(Color.FromArgb(110, 0, 220, 255), 1))
            using (Pen floor = new Pen(Color.FromArgb(160, 255, 215, 110), 2))
            using (Font font = new Font("Segoe UI", 16, FontStyle.Bold))
            using (Brush brush = new SolidBrush(Color.White))
            {
                for (int i = 0; i < n; i++)
                {
                    int ox = i * cellW;
                    g.DrawLine(guide, ox + cellW / 2, 0, ox + cellW / 2, cellH);
                    using (Bitmap img = new Bitmap(pngPaths[i]))
                    {
                        double s = Math.Min((cellW - 24.0) / img.Width, (cellH - 56.0) / img.Height);
                        int dw = (int)Math.Round(img.Width * s);
                        int dh = (int)Math.Round(img.Height * s);
                        int dx = ox + (cellW - dw) / 2;
                        int dy = cellH - 24 - dh;
                        g.DrawImage(img, dx, dy, dw, dh);
                        int footLineY = dy + (int)Math.Round(dh * (1.0 - 16.0 / img.Height));
                        g.DrawLine(floor, ox + 20, footLineY, ox + cellW - 20, footLineY);
                    }
                    g.DrawString(labels[i], font, brush, ox + 14, 12);
                }
            }
        }
        Directory.CreateDirectory(Path.GetDirectoryName(outPath));
        sheet.Save(outPath, ImageFormat.Png);
        sheet.Dispose();
    }
}
"@

Add-Type -TypeDefinition $code -ReferencedAssemblies System.Drawing

$repo = "C:\Users\Administrator\.gemini\antigravity\scratch\sky-odyssey"
$desktopDir = "C:\Users\Administrator\Desktop\新版人物图"
$items = @(
    @{ Id = "h01"; Src = "C:\Users\Administrator\.gemini\antigravity\brain\742cf151-434d-407d-957d-4d7dcf513586\.user_uploaded\media_1795963383371_dc331412.jpg" },
    @{ Id = "h02"; Src = Join-Path $desktopDir "d884ba0e-299e-456c-b9c1-bf678ab869b9.png" },
    @{ Id = "h03"; Src = Join-Path $desktopDir "5a51ea46-2821-4c3b-af47-dd4dcac796a8.png" },
    @{ Id = "h04"; Src = Join-Path $desktopDir "76dca9f4-b71a-40b1-9ddf-c98b0b27afa6.png" },
    @{ Id = "h05"; Src = Join-Path $desktopDir "0b1d5f73-693a-430a-97da-ec4f3520388b.png" }
)

$rawBackupDir = Join-Path $repo "raw_art\rig_bodies"
New-Item -ItemType Directory -Force -Path $rawBackupDir | Out-Null

$dstPaths = @()
$labels = @()
foreach ($it in $items) {
    $ext = [System.IO.Path]::GetExtension($it.Src)
    Copy-Item -LiteralPath $it.Src -Destination (Join-Path $rawBackupDir ($it.Id + "_raw" + $ext)) -Force
    $dst = Join-Path $repo ("assets\chibi\rig\" + $it.Id + "_body.png")
    $info = [RigBodyMatter]::ProcessOne($it.Src, $dst, 1024)
    $kb = [Math]::Round((Get-Item $dst).Length / 1024.0, 1)
    Write-Output ("$($it.Id)_body.png -> $info, ${kb} KB")
    $dstPaths += $dst
    $labels += $it.Id
}

$preview = "C:\Users\Administrator\.gemini\antigravity\brain\742cf151-434d-407d-957d-4d7dcf513586\scratch\rig_qa_preview.png"
[RigBodyMatter]::BuildPreview($dstPaths, $labels, $preview)
Write-Output ("Preview saved: " + $preview)
