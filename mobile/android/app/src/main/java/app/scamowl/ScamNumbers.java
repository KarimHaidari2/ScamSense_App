package app.scamowl;

import android.content.Context;
import android.content.SharedPreferences;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * ScamOwl's list of scam phone numbers (numbers 2 or more people reported), kept on the phone so calls
 * can be checked instantly, even with no internet. Refreshed from the ScamOwl server every 6 hours.
 */
public final class ScamNumbers {
    static final String SERVER = "https://scamsense-514006.appspot.com/"; // ScamOwl's front door
    private static final String PREFS = "scamowl_numbers";
    private static final long REFRESH_MS = 6L * 60 * 60 * 1000;

    private ScamNumbers() {}

    private static SharedPreferences prefs(Context c) {
        return c.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /** "+15551234567", or "" if it isn't a usable phone number. */
    public static String e164(String raw) {
        if (raw == null) return "";
        String s = raw.trim();
        String d = s.replaceAll("[^0-9]", "");
        if (!s.startsWith("+")) {
            if (d.length() == 10) d = "1" + d;
            if (!(d.length() == 11 && d.charAt(0) == '1')) return "";
        }
        if (d.length() < 8 || d.length() > 15) return "";
        return "+" + d;
    }

    /** What the list says about this number: its kind ("Fake bank"...) and report count, or null. */
    public static String[] lookup(Context c, String number) {
        String n = e164(number);
        if (n.isEmpty()) return null;
        String v = prefs(c).getString("n:" + n, null);
        return v == null ? null : v.split("\\|", 2);
    }

    public static boolean stale(Context c) {
        return System.currentTimeMillis() - prefs(c).getLong("at", 0) > REFRESH_MS;
    }

    public static int count(Context c) {
        return prefs(c).getInt("count", 0);
    }

    /** Downloads the newest list. Call it off the main thread. */
    public static int refresh(Context c) throws Exception {
        HttpURLConnection h = (HttpURLConnection) new URL(SERVER).openConnection();
        h.setConnectTimeout(15000);
        h.setReadTimeout(30000);
        h.setRequestMethod("POST");
        h.setDoOutput(true);
        h.setRequestProperty("Content-Type", "text/plain;charset=utf-8");
        try (OutputStream o = h.getOutputStream()) {
            o.write("{\"mode\":\"numbers\",\"app\":\"android\"}".getBytes(StandardCharsets.UTF_8));
        }
        StringBuilder sb = new StringBuilder();
        try (BufferedReader r = new BufferedReader(new InputStreamReader(h.getInputStream(), StandardCharsets.UTF_8))) {
            String line;
            while ((line = r.readLine()) != null) sb.append(line);
        }
        JSONArray list = new JSONObject(sb.toString()).optJSONArray("numbers");
        if (list == null) throw new Exception("no list");
        SharedPreferences.Editor e = prefs(c).edit().clear();
        for (int i = 0; i < list.length(); i++) {
            JSONObject x = list.getJSONObject(i);
            String n = e164(x.optString("n"));
            if (!n.isEmpty()) e.putString("n:" + n, x.optString("k", "Scam call") + "|" + x.optInt("c", 2));
        }
        e.putLong("at", System.currentTimeMillis()).putInt("count", list.length()).apply();
        return list.length();
    }

    /** Refreshes in the background if the list is older than 6 hours. */
    public static void refreshSoon(Context c) {
        if (!stale(c)) return;
        Context app = c.getApplicationContext();
        new Thread(() -> {
            try {
                refresh(app);
            } catch (Exception ignored) {
                // No internet right now: the phone keeps using the list it has.
            }
        }).start();
    }
}
