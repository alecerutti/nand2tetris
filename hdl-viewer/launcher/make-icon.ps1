# Draws the HDL Viewer icon (a Nand gate) and writes launcher\hdl-viewer.ico.
# The .ico holds several sizes so Windows picks a sharp one everywhere.
# Usage:  .\make-icon.ps1 [-Preview file.png]   (-Preview also saves a 256px PNG)
param([string]$Preview = '')
$ErrorActionPreference = 'Stop'

Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;

public static class HdlIcon {
    // Drawn on a 256x256 grid, scaled to each size.
    static Bitmap Render(int size) {
        var bmp = new Bitmap(size, size, PixelFormat.Format32bppArgb);
        using (var g = Graphics.FromImage(bmp)) {
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.PixelOffsetMode = PixelOffsetMode.HighQuality;
            g.Clear(Color.Transparent);
            float k = size / 256f;
            g.ScaleTransform(k, k);
            bool small = size <= 32;

            using (var bg = RoundedRect(8, 8, 240, 240, 48))
            using (var brush = new LinearGradientBrush(new PointF(0, 8), new PointF(0, 248),
                       Color.FromArgb(0x3b, 0x82, 0xf6), Color.FromArgb(0x1d, 0x4e, 0xd8)))
                g.FillPath(brush, bg);

            float wire = small ? Math.Max(16f, 1.7f / k) : 14f;
            using (var pen = new Pen(Color.White, wire)) {
                pen.StartCap = LineCap.Round;
                pen.EndCap = LineCap.Round;
                g.DrawLine(pen, 32, 100, 78, 100);
                g.DrawLine(pen, 32, 156, 78, 156);
                g.DrawLine(pen, 214, 128, 232, 128);
            }

            using (var body = new GraphicsPath()) {
                body.AddLine(78, 72, 128, 72);
                body.AddArc(72, 72, 112, 112, -90, 180);
                body.AddLine(128, 184, 78, 184);
                body.CloseFigure();
                g.FillPath(Brushes.White, body);
            }

            if (small) {
                g.FillEllipse(Brushes.White, 186, 114, 28, 28);
            } else {
                using (var pen = new Pen(Color.White, 10f))
                    g.DrawEllipse(pen, 186, 116, 24, 24);
            }
        }
        return bmp;
    }

    static GraphicsPath RoundedRect(float x, float y, float w, float h, float r) {
        var p = new GraphicsPath();
        float d = r * 2;
        p.AddArc(x, y, d, d, 180, 90);
        p.AddArc(x + w - d, y, d, d, 270, 90);
        p.AddArc(x + w - d, y + h - d, d, d, 0, 90);
        p.AddArc(x, y + h - d, d, d, 90, 90);
        p.CloseFigure();
        return p;
    }

    // Classic DIB entry (32-bit BGRA + AND mask): readable by every Windows tool.
    static byte[] Dib(Bitmap bmp) {
        int s = bmp.Width;
        var ms = new MemoryStream();
        var w = new BinaryWriter(ms);
        w.Write(40); w.Write(s); w.Write(s * 2); w.Write((short)1); w.Write((short)32);
        w.Write(0); w.Write(0); w.Write(0); w.Write(0); w.Write(0); w.Write(0);
        for (int y = s - 1; y >= 0; y--)
            for (int x = 0; x < s; x++) {
                Color c = bmp.GetPixel(x, y);
                w.Write(c.B); w.Write(c.G); w.Write(c.R); w.Write(c.A);
            }
        int maskRow = ((s + 31) / 32) * 4;
        w.Write(new byte[maskRow * s]); // all zero: alpha channel decides
        return ms.ToArray();
    }

    static byte[] Png(Bitmap bmp) {
        var ms = new MemoryStream();
        bmp.Save(ms, ImageFormat.Png);
        return ms.ToArray();
    }

    public static void Write(string icoPath, string pngPath) {
        int[] sizes = { 16, 20, 24, 32, 40, 48, 64, 256 };
        var images = new List<byte[]>();
        foreach (int s in sizes)
            using (var bmp = Render(s)) {
                images.Add(s == 256 ? Png(bmp) : Dib(bmp));
                if (s == 256 && !string.IsNullOrEmpty(pngPath)) bmp.Save(pngPath, ImageFormat.Png);
            }

        using (var f = new BinaryWriter(File.Create(icoPath))) {
            f.Write((short)0); f.Write((short)1); f.Write((short)sizes.Length);
            int offset = 6 + 16 * sizes.Length;
            for (int i = 0; i < sizes.Length; i++) {
                byte dim = (byte)(sizes[i] >= 256 ? 0 : sizes[i]);
                f.Write(dim); f.Write(dim); f.Write((byte)0); f.Write((byte)0);
                f.Write((short)1); f.Write((short)32);
                f.Write(images[i].Length); f.Write(offset);
                offset += images[i].Length;
            }
            foreach (var img in images) f.Write(img);
        }
    }
}
'@

$ico = Join-Path $PSScriptRoot 'hdl-viewer.ico'
[HdlIcon]::Write($ico, $Preview)
Write-Host "Icon written: $ico"
