package app.scamowl;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.telecom.Call;
import android.telecom.CallScreeningService;
import androidx.core.app.NotificationCompat;

/**
 * Android asks ScamOwl about every incoming call from a number that isn't in the person's contacts,
 * before it rings. ScamOwl answers in a split second, on the phone, from its scam-number list and a few
 * rules (faked caller ID, "one-ring" island numbers). Nothing about the call is sent anywhere.
 *  - Known scam number: silenced (or blocked, if the person chose "Block") and a notification says why.
 *  - Faked or one-ring number: a warning notification while it rings.
 *  - Anything else: rings normally.
 */
public class ScamCallScreeningService extends CallScreeningService {
    static final String CHANNEL = "scamowl_calls";
    static final String PREFS = "scamowl_settings";
    // Area codes that look American but are island countries; calling back can cost a lot ("one-ring" scams).
    private static final String ISLANDS = ",242,246,264,268,284,345,441,473,649,658,664,721,758,767,784,809,829,849,868,869,876,";

    @Override
    public void onScreenCall(Call.Details details) {
        CallResponse.Builder ok = new CallResponse.Builder();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && details.getCallDirection() != Call.Details.DIRECTION_INCOMING) {
            respondToCall(details, ok.build());
            return;
        }
        Uri h = details.getHandle();
        String raw = h == null ? "" : h.getSchemeSpecificPart();
        String number = ScamNumbers.e164(raw);
        String[] hit = number.isEmpty() ? null : ScamNumbers.lookup(this, number);
        String digits = number.startsWith("+1") ? number.substring(2) : "";
        boolean faked = digits.length() == 10 && (digits.charAt(0) <= '1' || digits.charAt(3) <= '1');
        boolean island = digits.length() == 10 && ISLANDS.contains("," + digits.substring(0, 3) + ",");

        if (hit != null || faked) {
            boolean block = getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean("block", false);
            CallResponse.Builder r = new CallResponse.Builder();
            if (block) {
                r.setDisallowCall(true).setRejectCall(true).setSkipNotification(false).setSkipCallLog(false);
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                r.setSilenceCall(true);
            }
            respondToCall(details, r.build());
            String why = hit != null
                    ? hit[0] + ", reported by " + (hit.length > 1 ? hit[1] : "2") + " ScamOwl users"
                    : "The caller ID is faked. That number can't exist.";
            notifyPerson(block ? "ScamOwl blocked a scam call" : "ScamOwl silenced a likely scam call",
                    pretty(number) + ". " + why + ". Don't call back.", number);
        } else {
            respondToCall(details, ok.build());
            if (island) {
                notifyPerson("Careful: international call",
                        pretty(number) + " looks American but is an island country. If you don't know them, don't call back: it can cost a lot.",
                        number);
            }
        }
        ScamNumbers.refreshSoon(this);
    }

    private static String pretty(String n) {
        if (n.startsWith("+1") && n.length() == 12)
            return "(" + n.substring(2, 5) + ") " + n.substring(5, 8) + "-" + n.substring(8);
        return n.isEmpty() ? "A hidden number" : n;
    }

    private void notifyPerson(String title, String text, String number) {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            nm.createNotificationChannel(new NotificationChannel(CHANNEL, "Scam calls", NotificationManager.IMPORTANCE_HIGH));
        }
        Intent open = new Intent(this, MainActivity.class)
                .setAction(Intent.ACTION_VIEW)
                .putExtra("check", number)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(this, number.hashCode(), open,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        NotificationCompat.Builder b = new NotificationCompat.Builder(this, CHANNEL)
                .setSmallIcon(R.mipmap.ic_launcher)
                .setContentTitle(title)
                .setContentText(text)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(text))
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setContentIntent(pi)
                .setAutoCancel(true);
        try {
            nm.notify(number.hashCode(), b.build());
        } catch (SecurityException ignored) {
            // The person didn't allow notifications.
        }
    }
}
