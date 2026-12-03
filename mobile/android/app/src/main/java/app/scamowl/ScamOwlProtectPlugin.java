package app.scamowl;

import android.Manifest;
import android.app.role.RoleManager;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import androidx.activity.result.ActivityResult;
import androidx.core.app.ActivityCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * The bridge between the ScamOwl app screens (web) and the phone's own protection.
 * From the app: Capacitor.Plugins.ScamOwlProtect.status() / enableCalls() / setBlock({block}) / refreshList().
 */
@CapacitorPlugin(name = "ScamOwlProtect")
public class ScamOwlProtectPlugin extends Plugin {

    private boolean callsOn() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return false;
        RoleManager rm = (RoleManager) getContext().getSystemService(Context.ROLE_SERVICE);
        return rm != null && rm.isRoleHeld(RoleManager.ROLE_CALL_SCREENING);
    }

    @PluginMethod
    public void status(PluginCall call) {
        Context c = getContext();
        JSObject r = new JSObject();
        r.put("platform", "android");
        r.put("calls", callsOn());
        r.put("callsSupported", Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q);
        r.put("texts", false); // Android only lets the main texting app read texts: people use Share → ScamOwl
        r.put("block", c.getSharedPreferences(ScamCallScreeningService.PREFS, Context.MODE_PRIVATE).getBoolean("block", false));
        r.put("listCount", ScamNumbers.count(c));
        call.resolve(r);
    }

    @PluginMethod
    public void enableCalls(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 33) {
            ActivityCompat.requestPermissions(getActivity(), new String[] { Manifest.permission.POST_NOTIFICATIONS }, 7);
        }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            call.reject("Call protection needs Android 10 or newer.");
            return;
        }
        if (callsOn()) {
            status(call);
            return;
        }
        RoleManager rm = (RoleManager) getContext().getSystemService(Context.ROLE_SERVICE);
        Intent i = rm.createRequestRoleIntent(RoleManager.ROLE_CALL_SCREENING);
        startActivityForResult(call, i, "roleResult");
    }

    @ActivityCallback
    private void roleResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        ScamNumbers.refreshSoon(getContext());
        status(call);
    }

    @PluginMethod
    public void setBlock(PluginCall call) {
        boolean block = Boolean.TRUE.equals(call.getBoolean("block", false));
        getContext().getSharedPreferences(ScamCallScreeningService.PREFS, Context.MODE_PRIVATE).edit().putBoolean("block", block).apply();
        status(call);
    }

    @PluginMethod
    public void refreshList(PluginCall call) {
        Context c = getContext();
        new Thread(() -> {
            try {
                int n = ScamNumbers.refresh(c);
                JSObject r = new JSObject();
                r.put("listCount", n);
                call.resolve(r);
            } catch (Exception e) {
                call.reject("Couldn't download the scam-number list. Check the internet and try again.");
            }
        }).start();
    }
}
