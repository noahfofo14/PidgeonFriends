package app.pidgeonfriends;

import android.Manifest;
import android.app.Activity;
import android.content.*;
import android.content.pm.PackageManager;
import android.graphics.*;
import android.media.ExifInterface;
import android.net.Uri;
import android.os.*;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;
import android.util.Log;
import android.webkit.*;
import java.io.*;
import java.text.*;
import java.util.*;

/** Mostra l'interfaccia (assets/www) e le offre fotocamera, file e galleria. L'app non ha il permesso per internet. */
public class MainActivity extends Activity {
    // Dominio che Google riserva ai file interni delle app: nessuna richiesta esce dal telefono
    private static final String HOST = "appassets.androidplatform.net", HOME = "https://" + HOST + "/www/index.html";
    private static final int CAMERA = 1, PICK = 2, EXPORT = 3, IMPORT = 4;
    private WebView web;
    private Store store;
    private PermissionRequest waiting;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        store = new Store(new File(getFilesDir(), "archivio"));
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.cielo));
        setContentView(web);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        web.addJavascriptInterface(new Bridge(), "Native");
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return serve(r.getUrl()); }
            @Override public boolean shouldOverrideUrlLoading(WebView v, String url) { return !url.startsWith(HOME); }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(PermissionRequest r) { camera(r); }
            @Override public void onPermissionRequestCanceled(PermissionRequest r) { if (waiting == r) waiting = null; }
        });
        web.loadUrl(HOME);
    }

    @Override protected void onStart() { super.onStart(); web.onResume(); }
    @Override protected void onStop() { web.onPause(); super.onStop(); }
    @Override protected void onDestroy() { web.destroy(); super.onDestroy(); }

    @Override public void onBackPressed() {
        web.evaluateJavascript("window.app ? app.back() : false", new ValueCallback<String>() {
            @Override public void onReceiveValue(String v) { if (!"true".equals(v)) moveTaskToBack(true); }
        });
    }

    /* ---------- file dell'app ---------- */

    private static String mime(String p) {
        String e = p.substring(p.lastIndexOf('.') + 1);
        switch (e) {
            case "html": return "text/html";
            case "js": case "mjs": return "text/javascript";
            case "css": return "text/css";
            case "svg": return "image/svg+xml";
            case "json": return "application/json";
            case "wasm": return "application/wasm";
            case "jpg": return "image/jpeg";
            case "woff2": return "font/woff2";
            default: return "application/octet-stream";
        }
    }

    private WebResourceResponse serve(Uri u) {
        if ("blob".equals(u.getScheme()) || "data".equals(u.getScheme())) return null;
        String p = u.getPath();
        Map<String, String> h = new HashMap<>();
        h.put("Cache-Control", "no-store");
        try {
            if (!HOST.equals(u.getHost()) || p == null) throw new FileNotFoundException();
            InputStream in;
            if (p.startsWith("/www/") && !p.contains("..")) in = getAssets().open(p.substring(1));
            else if (p.startsWith("/media/")) in = store.open(p.substring(7));
            else throw new FileNotFoundException();
            String m = mime(p);
            return new WebResourceResponse(m, m.startsWith("text/") ? "utf-8" : null, 200, "OK", h, in);
        } catch (IOException e) {
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", h, new ByteArrayInputStream(new byte[0]));
        }
    }

    /* ---------- fotocamera ---------- */

    private void camera(PermissionRequest r) {
        if (!HOST.equals(r.getOrigin().getHost()) || !Arrays.asList(r.getResources()).contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE)) { r.deny(); return; }
        if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) { r.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE}); return; }
        waiting = r;
        requestPermissions(new String[]{Manifest.permission.CAMERA}, CAMERA);
    }

    @Override public void onRequestPermissionsResult(int code, String[] p, int[] g) {
        if (code != CAMERA || waiting == null) return;
        PermissionRequest r = waiting;
        waiting = null;
        if (g.length > 0 && g[0] == PackageManager.PERMISSION_GRANTED) r.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
        else r.deny();
    }

    /* ---------- finestre di sistema ---------- */

    private void tell(final String js) {
        runOnUiThread(new Runnable() { @Override public void run() { web.evaluateJavascript(js, null); } });
    }

    private void open(final Intent i, final int code) {
        runOnUiThread(new Runnable() {
            @Override public void run() {
                try { startActivityForResult(i, code); }
                catch (ActivityNotFoundException e) { done(code, false); }
            }
        });
    }

    private void done(int code, boolean ok) {
        if (code == PICK) tell("app.picked([])");
        else tell("app.backup('" + (code == EXPORT ? "export" : "import") + "'," + ok + ")");
    }

    @Override protected void onActivityResult(final int code, int result, final Intent d) {
        if (result != RESULT_OK || d == null) return;
        final List<Uri> uris = new ArrayList<>();
        if (d.getClipData() != null) for (int i = 0; i < d.getClipData().getItemCount(); i++) uris.add(d.getClipData().getItemAt(i).getUri());
        else if (d.getData() != null) uris.add(d.getData());
        if (uris.isEmpty()) return;
        new Thread() {
            @Override public void run() {
                if (code == PICK) { tell("app.opening(" + Math.min(uris.size(), 40) + ")"); tell("app.picked([" + take(uris) + "])"); return; }
                boolean ok = false;
                try {
                    if (code == EXPORT) try (OutputStream o = getContentResolver().openOutputStream(uris.get(0), "w")) { store.zip(o); }
                    else try (InputStream in = getContentResolver().openInputStream(uris.get(0))) { store.unzip(in); }
                    ok = true;
                } catch (Exception e) { Log.w("PidgeonFriends", "copia", e); }
                done(code, ok);
            }
        }.start();
    }

    /** Porta le foto scelte in inbox/, dritte e in JPEG (anche le HEIC, che la WebView non apre). */
    private String take(List<Uri> uris) {
        StringBuilder js = new StringBuilder();
        long stamp = System.currentTimeMillis();
        for (int i = 0; i < Math.min(uris.size(), 40); i++) {
            File t = new File(getCacheDir(), "arrivo");
            try {
                try (InputStream in = getContentResolver().openInputStream(uris.get(i)); OutputStream o = new FileOutputStream(t)) { Store.copy(in, o); }
                int turn = 0; boolean mirror = false; long taken = 0;
                try {
                    ExifInterface x = new ExifInterface(t.getPath());
                    int o = x.getAttributeInt(ExifInterface.TAG_ORIENTATION, 1);
                    turn = o == 3 || o == 4 ? 180 : o == 6 || o == 5 ? 90 : o == 8 || o == 7 ? 270 : 0;
                    mirror = o == 2 || o == 4 || o == 5 || o == 7;
                    String when = x.getAttribute("DateTimeOriginal");
                    if (when == null) when = x.getAttribute(ExifInterface.TAG_DATETIME);
                    if (when != null) taken = new SimpleDateFormat("yyyy:MM:dd HH:mm:ss", Locale.ROOT).parse(when).getTime();
                    if (taken < 0 || taken > stamp) taken = 0;
                } catch (IOException | ParseException e) { Log.i("PidgeonFriends", "senza dati di scatto"); }
                BitmapFactory.Options b = new BitmapFactory.Options();
                b.inJustDecodeBounds = true;
                BitmapFactory.decodeFile(t.getPath(), b);
                b.inJustDecodeBounds = false;
                for (b.inSampleSize = 1; Math.max(b.outWidth, b.outHeight) / (b.inSampleSize * 2) >= 2048; ) b.inSampleSize *= 2;
                Bitmap p = BitmapFactory.decodeFile(t.getPath(), b);
                if (p == null) continue;
                float k = Math.min(1f, 2048f / Math.max(p.getWidth(), p.getHeight()));
                Matrix m = new Matrix();
                m.postScale(mirror ? -k : k, k);
                m.postRotate(turn);
                Bitmap q = Bitmap.createBitmap(p, 0, 0, p.getWidth(), p.getHeight(), m, true);
                ByteArrayOutputStream o = new ByteArrayOutputStream();
                q.compress(Bitmap.CompressFormat.JPEG, 92, o);
                String name = "inbox/" + stamp + "-" + i + ".jpg";
                store.write(name, o.toByteArray());
                if (js.length() > 0) js.append(',');
                js.append("{url:'/media/").append(name).append("',taken:").append(taken).append('}');
                if (q != p) q.recycle();
                p.recycle();
            } catch (Exception | OutOfMemoryError e) { Log.w("PidgeonFriends", "foto", e); }
            finally { t.delete(); }
        }
        return js.toString();
    }

    /** Metodi che la pagina chiama come Native.xxx(). */
    private final class Bridge {
        @JavascriptInterface public String load() {
            try { return new String(store.read("data.json"), "UTF-8"); } catch (IOException e) { return ""; }
        }
        @JavascriptInterface public boolean save(String path, String b64) {
            try { store.write(path, Base64.decode(b64, Base64.DEFAULT)); return true; }
            catch (Exception e) { Log.w("PidgeonFriends", "salvataggio", e); return false; }
        }
        @JavascriptInterface public void remove(String path) {
            try { store.remove(path); } catch (IOException e) { Log.w("PidgeonFriends", "eliminazione", e); }
        }
        @JavascriptInterface public void clearInbox() { store.clearInbox(); }
        @JavascriptInterface public boolean hasGallery() { return Build.VERSION.SDK_INT >= 29; }
        @JavascriptInterface public void toGallery(final String path, final String name) {
            if (!hasGallery()) return;
            new Thread() {
                @Override public void run() {
                    ContentValues v = new ContentValues();
                    v.put(MediaStore.MediaColumns.DISPLAY_NAME, name.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_") + ".jpg");
                    v.put(MediaStore.MediaColumns.MIME_TYPE, "image/jpeg");
                    v.put("relative_path", "Pictures/PidgeonFriends");
                    v.put(MediaStore.Images.Media.DATE_TAKEN, System.currentTimeMillis());
                    Uri u = null;
                    try {
                        u = getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, v);
                        try (InputStream in = store.open(path); OutputStream o = getContentResolver().openOutputStream(u)) { Store.copy(in, o); }
                    } catch (Exception e) {
                        Log.w("PidgeonFriends", "galleria", e);
                        if (u != null) getContentResolver().delete(u, null, null);
                    }
                }
            }.start();
        }
        @JavascriptInterface public void pick() {
            open(new Intent(Intent.ACTION_GET_CONTENT).setType("image/*").addCategory(Intent.CATEGORY_OPENABLE).putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true), PICK);
        }
        @JavascriptInterface public void exportBackup(String name) {
            open(new Intent(Intent.ACTION_CREATE_DOCUMENT).setType("application/zip").addCategory(Intent.CATEGORY_OPENABLE).putExtra(Intent.EXTRA_TITLE, name), EXPORT);
        }
        @JavascriptInterface public void importBackup() {
            open(new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("*/*").addCategory(Intent.CATEGORY_OPENABLE).putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"application/zip", "application/x-zip-compressed", "application/octet-stream"}), IMPORT);
        }
        @JavascriptInterface public void openSettings() {
            open(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getPackageName(), null)), 0);
        }
        @JavascriptInterface public void awake(final boolean on) {
            runOnUiThread(new Runnable() { @Override public void run() { web.setKeepScreenOn(on); } });
        }
    }
}
