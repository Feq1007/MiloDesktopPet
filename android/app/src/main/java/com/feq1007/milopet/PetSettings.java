package com.feq1007.milopet;

import android.content.Context;
import android.content.SharedPreferences;

/** Persistent settings shared between MainActivity and PetOverlayService. */
final class PetSettings {
    private static final String PREF = "milo_pet";
    static final String KEY_SCALE = "scale";
    static final String KEY_WALKING = "walking";
    static final String KEY_BUBBLES = "bubbles";
    static final String KEY_X = "x";
    static final String KEY_Y = "y";
    static final String KEY_PASSTHROUGH = "passthrough";

    private PetSettings() {}

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREF, Context.MODE_PRIVATE);
    }

    static float scale(Context c) {
        return prefs(c).getFloat(KEY_SCALE, 0.8f);
    }

    static boolean walking(Context c) {
        return prefs(c).getBoolean(KEY_WALKING, false);
    }

    static boolean bubbles(Context c) {
        return prefs(c).getBoolean(KEY_BUBBLES, true);
    }

    static boolean passthrough(Context c) {
        return prefs(c).getBoolean(KEY_PASSTHROUGH, false);
    }

    static String toJson(Context c) {
        return "{\"scale\":" + scale(c)
                + ",\"walking\":" + walking(c)
                + ",\"bubbles\":" + bubbles(c) + "}";
    }

    static void putFloat(Context c, String key, float value) {
        prefs(c).edit().putFloat(key, value).apply();
    }

    static void putBoolean(Context c, String key, boolean value) {
        prefs(c).edit().putBoolean(key, value).apply();
    }

    static void putInt(Context c, String key, int value) {
        prefs(c).edit().putInt(key, value).apply();
    }

    static void clearPosition(Context c) {
        prefs(c).edit().remove(KEY_X).remove(KEY_Y).apply();
    }
}
