package org.digestjournal.mobile;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.provider.MediaStore;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient.FileChooserParams;
import androidx.core.content.FileProvider;

import java.io.File;
import java.io.OutputStream;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import javax.net.ssl.HttpsURLConnection;

final class JournalFiles {
    private static final int PICK = 61, CAMERA = 62, SAVE = 63;
    private final MainActivity activity;
    private ValueCallback<Uri[]> input;
    private Uri photo;
    private String csv, url, cookie;

    JournalFiles(MainActivity activity) {
        this.activity = activity;
        File[] old = captures().listFiles();
        if (old != null) for (File file : old) file.delete();
    }

    private File captures() { return new File(activity.getCacheDir(), "captures"); }

    void choose(ValueCallback<Uri[]> callback, FileChooserParams params) {
        cancel();
        input = callback;
        if (params.isCaptureEnabled()) { activity.requestCamera(false); return; }
        Intent select = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE);
        String[] types = params.getAcceptTypes();
        select.setType(types.length == 1 && types[0].startsWith("image/") ? "image/*" : "*/*");
        try { activity.startActivityForResult(select, PICK); }
        catch (Exception e) { cancel(); activity.message("No file picker available."); }
    }

    void capture() {
        try {
            captures().mkdirs();
            File file = File.createTempFile("entry", ".jpg", captures());
            photo = FileProvider.getUriForFile(activity,activity.getPackageName()+".files",file);
            Intent camera = new Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT,photo)
                    .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            activity.startActivityForResult(camera,CAMERA);
        } catch (Exception e) { cancel(); activity.message("Camera unavailable. Choose an image instead."); }
    }

    void cancel() {
        if (input != null) input.onReceiveValue(null);
        input = null;
        photo = null;
    }

    void result(int request, int result, Intent data) {
        if (request == SAVE) {
            if (result == Activity.RESULT_OK && data != null && data.getData() != null) {
                Uri file = data.getData();
                String payload = csv, source = url, session = cookie;
                new Thread(() -> write(file, payload, source, session)).start();
            }
            csv = url = cookie = null;
        } else if (input != null && (request == CAMERA || request == PICK)) {
            Uri file = request == CAMERA ? photo : data == null ? null : data.getData();
            if (result == Activity.RESULT_OK && file != null && "content".equals(file.getScheme())) {
                input.onReceiveValue(new Uri[]{file});
                input = null;
            }
            cancel();
        }
    }

    void saveCSV(String name, String data) {
        if (!name.matches("digest-[a-z0-9-]+\\.csv")) return;
        csv = data;
        save(name,"text/csv");
    }

    void download(String address, String auth) {
        String path = Uri.parse(address).getPath();
        if (path == null || auth == null || !(path.endsWith("/api/export") || path.endsWith("/api/reminders"))) {
            activity.message("Choose a journal export or calendar file.");
            return;
        }
        url = address;
        cookie = auth;
        if (path.endsWith("/api/export")) save("digest-export.json","application/json");
        else save("digest-reminders.ics","text/calendar");
    }

    private void save(String name,String mime) {
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT).setType(mime)
                .addCategory(Intent.CATEGORY_OPENABLE).putExtra(Intent.EXTRA_TITLE,name);
        try { activity.startActivityForResult(intent,SAVE); }
        catch (Exception e) { csv = url = cookie = null; activity.message("No document picker available."); }
    }

    private void write(Uri file,String data,String address,String auth) {
        try (OutputStream out = activity.getContentResolver().openOutputStream(file)) {
            if (data != null) out.write(data.getBytes(StandardCharsets.UTF_8));
            else {
                HttpsURLConnection request = (HttpsURLConnection) URI.create(address).toURL().openConnection();
                try {
                    request.setConnectTimeout(15000);
                    request.setReadTimeout(60000);
                    request.setInstanceFollowRedirects(false);
                    request.setRequestProperty("Cookie",auth);
                    if (request.getResponseCode() != 200) throw new IllegalStateException();
                    try (var stream = request.getInputStream()) {
                        byte[] chunk = new byte[16384];
                        int n;
                        while ((n = stream.read(chunk)) != -1) out.write(chunk,0,n);
                    }
                } finally { request.disconnect(); }
            }
            activity.runOnUiThread(() -> activity.message("Saved export."));
        } catch (Exception e) {
            activity.runOnUiThread(() -> activity.message("Couldn’t save the export. Try again."));
        }
    }
}
