package com.beautyandmusclepm.premisefield;

import android.app.Activity;
import android.content.Intent;
import android.os.Build;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.PluginMethod;
import com.google.ar.core.ArCoreApk;

@CapacitorPlugin(name = "RoomMeasure")
public class RoomMeasurePlugin extends Plugin {
    @PluginMethod
    public void availability(PluginCall call) {
        if (Build.VERSION.SDK_INT < 24) {
            JSObject result = new JSObject();
            result.put("supported", false);
            result.put("reason", "Android 7 or newer is required for AR measurement.");
            call.resolve(result);
            return;
        }
        ArCoreApk.getInstance().checkAvailabilityAsync(getContext(), availability -> {
            JSObject result = new JSObject();
            result.put("supported", availability.isSupported());
            result.put("reason", availability.isSupported() ? "" : "ARCore is unavailable on this device. Enter room dimensions manually.");
            call.resolve(result);
        });
    }

    @PluginMethod
    public void measure(PluginCall call) {
        if (Build.VERSION.SDK_INT < 24) {
            call.reject("Android 7 or newer is required for AR measurement.");
            return;
        }
        ArCoreApk.getInstance().checkAvailabilityAsync(getContext(), availability -> {
            // UNKNOWN_CHECKING is transient. requestInstall below is the authoritative
            // compatibility check, so only reject a confirmed unsupported device.
            if (availability.isUnsupported()) {
                call.reject("ARCore is unavailable on this device. Enter room dimensions manually.");
                return;
            }
            if (getActivity() == null) {
                call.reject("The AR screen is unavailable. Try again.");
                return;
            }
            getActivity().runOnUiThread(() -> {
                try {
                    ArCoreApk.InstallStatus status = ArCoreApk.getInstance().requestInstall(getActivity(), true);
                    if (status != ArCoreApk.InstallStatus.INSTALLED) {
                        call.reject("Finish installing Google Play Services for AR, then come back and tap the AR button again.");
                        return;
                    }
                    Intent intent = new Intent(getContext(), RoomMeasureActivity.class);
                    startActivityForResult(call, intent, "measurementResult");
                } catch (Exception error) {
                    call.reject("AR setup failed. Check Google Play Services for AR or enter dimensions manually.");
                }
            });
        });
    }

    @ActivityCallback
    private void measurementResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            String error = result.getData() == null ? null : result.getData().getStringExtra("error");
            call.reject(error != null ? error : "Room measurement was cancelled.");
            return;
        }
        String points = result.getData().getStringExtra("points");
        if (points == null) {
            call.reject("No floor points were captured.");
            return;
        }
        try {
            JSObject payload = new JSObject();
            payload.put("points", new JSArray(points));
            payload.put("source", "arcore-floor-plane");
            call.resolve(payload);
        } catch (Exception e) {
            call.reject("Could not read the measured floor points.");
        }
    }
}
