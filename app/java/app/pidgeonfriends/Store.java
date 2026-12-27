package app.pidgeonfriends;

import java.io.*;
import java.util.regex.Pattern;
import java.util.zip.*;

/** L'archivio dell'app: data.json, photos/, thumbs/ e inbox/ (foto in arrivo, temporanee). Solo Java, così si prova senza telefono. */
public final class Store {
    private static final Pattern OK = Pattern.compile("data\\.json|(photos|thumbs|inbox)/[a-z0-9-]+\\.jpg");
    private final File root, fresh, old;

    public Store(File root) {
        this.root = root;
        fresh = new File(root.getPath() + ".nuovo");
        old = new File(root.getPath() + ".vecchio");
        // Ripristino interrotto a metà: si torna all'archivio di prima
        if (!root.exists() && old.exists()) old.renameTo(root);
        root.mkdirs();
        if (new File(root, "data.json").exists()) wipe(old);
        wipe(fresh);
    }

    private static File at(File base, String path) throws IOException {
        if (path == null || !OK.matcher(path).matches()) throw new IOException("Percorso non valido");
        return new File(base, path);
    }

    public InputStream open(String path) throws IOException { return new FileInputStream(at(root, path)); }

    public byte[] read(String path) throws IOException {
        try (InputStream in = open(path)) { ByteArrayOutputStream o = new ByteArrayOutputStream(); copy(in, o); return o.toByteArray(); }
    }

    /** Scrive accanto e poi rinomina: se la batteria finisce a metà resta la versione di prima. */
    public synchronized void write(String path, byte[] data) throws IOException {
        File f = at(root, path), t = new File(f.getPath() + ".tmp");
        f.getParentFile().mkdirs();
        try (FileOutputStream o = new FileOutputStream(t)) { o.write(data); o.getFD().sync(); }
        if (!t.renameTo(f)) { t.delete(); throw new IOException("Scrittura non riuscita"); }
    }

    public synchronized void remove(String path) throws IOException { at(root, path).delete(); }

    public synchronized void clearInbox() { wipe(new File(root, "inbox")); }

    public synchronized void zip(OutputStream out) throws IOException {
        try (ZipOutputStream z = new ZipOutputStream(out)) {
            z.setLevel(Deflater.BEST_SPEED);
            put(z, "data.json");
            for (String dir : new String[]{"photos", "thumbs"}) {
                String[] names = new File(root, dir).list();
                if (names != null) for (String n : names) if (OK.matcher(dir + "/" + n).matches()) put(z, dir + "/" + n);
            }
        }
    }

    private void put(ZipOutputStream z, String path) throws IOException {
        z.putNextEntry(new ZipEntry(path));
        try (InputStream in = open(path)) { copy(in, z); }
        z.closeEntry();
    }

    /** Sostituisce tutto l'archivio, ma solo se la copia si legge per intero. */
    public synchronized void unzip(InputStream in) throws IOException {
        wipe(fresh);
        boolean data = false;
        try (ZipInputStream z = new ZipInputStream(in)) {
            for (ZipEntry e; (e = z.getNextEntry()) != null; ) {
                if (!OK.matcher(e.getName()).matches() || e.getName().startsWith("inbox")) continue;
                File f = at(fresh, e.getName());
                f.getParentFile().mkdirs();
                try (OutputStream o = new FileOutputStream(f)) { copy(z, o); }
                data |= e.getName().equals("data.json") && f.length() > 1;
            }
            if (!data) throw new IOException("Non è una copia di PidgeonFriends");
        } catch (IOException | IllegalArgumentException e) { wipe(fresh); throw new IOException(e); }
        wipe(old);
        if (!root.renameTo(old)) { wipe(fresh); throw new IOException("Ripristino non riuscito"); }
        if (!fresh.renameTo(root)) { old.renameTo(root); throw new IOException("Ripristino non riuscito"); }
        wipe(old);
    }

    static void copy(InputStream in, OutputStream out) throws IOException {
        byte[] b = new byte[65536];
        for (int n; (n = in.read(b)) > 0; ) out.write(b, 0, n);
    }

    private static void wipe(File f) {
        File[] l = f.listFiles();
        if (l != null) for (File x : l) wipe(x);
        f.delete();
    }
}
