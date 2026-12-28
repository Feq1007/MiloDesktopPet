package com.feq1007.milopet;

import android.app.Application;
import android.content.Context;

import java.io.File;
import java.io.PrintWriter;
import java.io.StringWriter;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/** Captures uncaught exceptions so OEM-specific crashes can be diagnosed. */
public class MiloApp extends Application {
    @Override
    public void onCreate() {
        super.onCreate();
        final Thread.UncaughtExceptionHandler previous =
                Thread.getDefaultUncaughtExceptionHandler();
        Thread.setDefaultUncaughtExceptionHandler((thread, error) -> {
            try {
                File dir = new File(getFilesDir(), "crash");
                dir.mkdirs();
                File file = new File(dir, "last-crash.txt");
                StringWriter sw = new StringWriter();
                error.printStackTrace(new PrintWriter(sw));
                String text = new SimpleDateFormat("yyyy-MM-dd HH:mm:ss", Locale.getDefault())
                        .format(new Date())
                        + "\nThread: " + thread.getName()
                        + "\nAndroid: " + android.os.Build.MANUFACTURER + " "
                        + android.os.Build.MODEL + " API " + android.os.Build.VERSION.SDK_INT
                        + "\n\n" + sw;
                Files.write(file.toPath(), text.getBytes(StandardCharsets.UTF_8));
            } catch (Exception ignored) {}
            if (previous != null) previous.uncaughtException(thread, error);
            else android.os.Process.killProcess(android.os.Process.myPid());
        });
    }

    public static File crashFile(Context c) {
        return new File(new File(c.getFilesDir(), "crash"), "last-crash.txt");
    }

    public static String readCrash(Context c) {
        try {
            File f = crashFile(c);
            return f.exists() ? new String(Files.readAllBytes(f.toPath()), StandardCharsets.UTF_8) : "";
        } catch (Exception e) {
            return "";
        }
    }
}
