package com.kitreaksa.citydrive;

import android.app.Activity;
import android.content.res.AssetManager;
import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.BufferedOutputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;

/**
 * Full-screen WebView host for City Drive.
 *
 * The game is a static ES-module site that fetches GLB files. Loading it from
 * file:// breaks those fetches, so a tiny loopback HTTP server serves the
 * bundled assets instead. Only 127.0.0.1 is bound; no traffic leaves the phone.
 */
public class MainActivity extends Activity {
    private WebView web;
    private AssetServer server;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        hideSystemUi();

        try {
            server = new AssetServer(getAssets());
            server.start();
        } catch (IOException err) {
            throw new IllegalStateException("Cannot start asset server", err);
        }

        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(6, 13, 24));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        web.setWebViewClient(new WebViewClient());
        web.setWebChromeClient(new WebChromeClient());

        setContentView(web);
        web.loadUrl("http://127.0.0.1:" + server.getPort() + "/index.html");
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemUi();
    }

    private void hideSystemUi() {
        getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
    }

    @Override
    public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        if (server != null) server.stop();
        if (web != null) web.destroy();
        super.onDestroy();
    }

    /** Minimal static file server for assets/www. */
    static final class AssetServer {
        private final AssetManager assets;
        private final ServerSocket socket;

        AssetServer(AssetManager assets) throws IOException {
            this.assets = assets;
            this.socket = new ServerSocket(0, 32, InetAddress.getByName("127.0.0.1"));
        }

        int getPort() {
            return socket.getLocalPort();
        }

        void start() {
            Thread thread = new Thread(() -> {
                while (!socket.isClosed()) {
                    try {
                        final Socket client = socket.accept();
                        Thread worker = new Thread(() -> handle(client));
                        worker.setDaemon(true);
                        worker.start();
                    } catch (IOException ignored) {
                        // Socket closed on shutdown.
                    }
                }
            });
            thread.setDaemon(true);
            thread.start();
        }

        void stop() {
            try {
                socket.close();
            } catch (IOException ignored) {
            }
        }

        private void handle(Socket client) {
            try (Socket socket = client) {
                socket.setSoTimeout(20000);
                InputStream in = socket.getInputStream();
                ByteArrayOutputStream head = new ByteArrayOutputStream();
                int b;
                int state = 0;
                while ((b = in.read()) != -1) {
                    head.write(b);
                    if (state == 0 && b == '\r') state = 1;
                    else if (state == 1 && b == '\n') state = 2;
                    else if (state == 2 && b == '\r') state = 3;
                    else if (state == 3 && b == '\n') break;
                    else state = 0;
                }
                String headText = new String(head.toByteArray(), StandardCharsets.ISO_8859_1);
                String[] parts = headText.split("\r\n")[0].split(" ");
                if (parts.length < 2 || !"GET".equals(parts[0])) {
                    respond(socket, 405, "text/plain; charset=utf-8", "Method Not Allowed".getBytes(StandardCharsets.UTF_8));
                    return;
                }

                String path = parts[1].split("\\?")[0];
                try {
                    path = URLDecoder.decode(path, "UTF-8");
                } catch (Exception ignored) {
                }
                if (path.isEmpty() || "/".equals(path)) path = "/index.html";
                if (path.contains("..")) {
                    respond(socket, 403, "text/plain; charset=utf-8", "Forbidden".getBytes(StandardCharsets.UTF_8));
                    return;
                }

                String asset = "www" + path;
                try (InputStream file = assets.open(asset)) {
                    respond(socket, 200, mime(path), readAll(file));
                } catch (IOException missing) {
                    respond(socket, 404, "text/plain; charset=utf-8", "Not Found".getBytes(StandardCharsets.UTF_8));
                }
            } catch (IOException ignored) {
            }
        }

        private static byte[] readAll(InputStream in) throws IOException {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[65536];
            int n;
            while ((n = in.read(buffer)) != -1) out.write(buffer, 0, n);
            return out.toByteArray();
        }

        private static void respond(Socket socket, int code, String type, byte[] body) throws IOException {
            String reason = code == 200 ? "OK" : code == 404 ? "Not Found" : code == 405 ? "Method Not Allowed" : "Forbidden";
            OutputStream out = new BufferedOutputStream(socket.getOutputStream());
            String header = "HTTP/1.1 " + code + " " + reason + "\r\n"
                    + "Content-Type: " + type + "\r\n"
                    + "Content-Length: " + body.length + "\r\n"
                    + "Cache-Control: no-cache\r\n"
                    + "Connection: close\r\n\r\n";
            out.write(header.getBytes(StandardCharsets.ISO_8859_1));
            out.write(body);
            out.flush();
        }

        private static String mime(String path) {
            String p = path.toLowerCase();
            if (p.endsWith(".html")) return "text/html; charset=utf-8";
            if (p.endsWith(".js") || p.endsWith(".mjs")) return "text/javascript; charset=utf-8";
            if (p.endsWith(".json")) return "application/json; charset=utf-8";
            if (p.endsWith(".css")) return "text/css; charset=utf-8";
            if (p.endsWith(".glb")) return "model/gltf-binary";
            if (p.endsWith(".wasm")) return "application/wasm";
            if (p.endsWith(".png")) return "image/png";
            if (p.endsWith(".jpg") || p.endsWith(".jpeg")) return "image/jpeg";
            if (p.endsWith(".webp")) return "image/webp";
            if (p.endsWith(".svg")) return "image/svg+xml";
            return "application/octet-stream";
        }
    }
}
