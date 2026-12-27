import app.pidgeonfriends.Store;
import java.io.*;
import java.nio.file.*;
import java.util.*;
import java.util.zip.*;

/** Prova dell'archivio: scrittura, percorsi cattivi, copia di sicurezza e ripristino. */
public class StoreTest {
    static int bad;
    static void ok(boolean c, String t) { System.out.println((c ? "ok  " : "NO  ") + t); if (!c) bad++; }
    static boolean fails(Runnable0 r) { try { r.run(); return false; } catch (IOException e) { return true; } }
    interface Runnable0 { void run() throws IOException; }
    public static void main(String[] a) throws Exception {
        Path d = Files.createTempDirectory("pf"); File root = new File(d.toFile(), "archivio"); Store s = new Store(root);
        byte[] img = new byte[300000]; new Random(1).nextBytes(img);
        ok(fails(() -> s.read("data.json")), "archivio nuovo vuoto");
        s.write("data.json", "{\"v\":1}".getBytes()); s.write("photos/a1.jpg", img); s.write("thumbs/a1-b2.jpg", img); s.write("inbox/1-0.jpg", img);
        ok(Arrays.equals(s.read("photos/a1.jpg"), img), "foto riletta uguale");
        for (String p : new String[]{"../x.jpg", "photos/../../x.jpg", "photos/A.jpg", "/etc/passwd", "photos/a.jpg/..", "altro/a.jpg", ""}) ok(fails(() -> s.write(p, img)), "rifiuta \"" + p + "\"");
        ByteArrayOutputStream z = new ByteArrayOutputStream(); s.zip(z);
        Set<String> names = new TreeSet<>(); try (ZipInputStream i = new ZipInputStream(new ByteArrayInputStream(z.toByteArray()))) { for (ZipEntry e; (e = i.getNextEntry()) != null; ) names.add(e.getName()); }
        ok(names.toString().equals("[data.json, photos/a1.jpg, thumbs/a1-b2.jpg]"), "copia completa, senza foto temporanee " + names);
        s.write("data.json", "{\"v\":2}".getBytes()); s.remove("photos/a1.jpg"); s.write("photos/z9.jpg", img);
        ok(fails(() -> s.unzip(new ByteArrayInputStream("non zip".getBytes()))) && new String(s.read("data.json")).equals("{\"v\":2}"), "file sbagliato: archivio intatto");
        byte[] half = Arrays.copyOf(z.toByteArray(), z.size() / 2);
        ok(fails(() -> s.unzip(new ByteArrayInputStream(half))) && Arrays.equals(s.read("photos/z9.jpg"), img), "copia troncata: archivio intatto");
        ByteArrayOutputStream evil = new ByteArrayOutputStream(); try (ZipOutputStream o = new ZipOutputStream(evil)) { o.putNextEntry(new ZipEntry("../../fuori.jpg")); o.write(1); o.closeEntry(); o.putNextEntry(new ZipEntry("data.json")); o.write("{\"v\":3}".getBytes()); o.closeEntry(); }
        s.unzip(new ByteArrayInputStream(evil.toByteArray())); ok(!new File(d.toFile(), "fuori.jpg").exists() && !new File(d.toFile().getParentFile(), "fuori.jpg").exists(), "zip malizioso non esce dalla cartella");
        s.unzip(new ByteArrayInputStream(z.toByteArray())); ok(new String(s.read("data.json")).equals("{\"v\":1}") && Arrays.equals(s.read("photos/a1.jpg"), img) && fails(() -> s.read("photos/z9.jpg")), "ripristino sostituisce tutto");
        new File(root, "x").delete(); ok(root.renameTo(new File(root + ".vecchio")), "spegnimento simulato durante il ripristino"); ok(Arrays.equals(new Store(root).read("photos/a1.jpg"), img), "archivio di prima recuperato");
        if (bad > 0) System.exit(1);
    }
}
