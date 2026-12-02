package com.beautyandmusclepm.premisefield;
import android.app.Activity;
import android.content.Intent;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
@CapacitorPlugin(name="BackupFiles")
public class BackupFilesPlugin extends Plugin {
 @PluginMethod public void appearance(PluginCall call) {
  getActivity().runOnUiThread(() -> {
   boolean dark = Boolean.TRUE.equals(call.getBoolean("dark", false));
   android.view.View decor = getActivity().getWindow().getDecorView();
   if(android.os.Build.VERSION.SDK_INT >= 30) {
    android.view.WindowInsetsController controller=decor.getWindowInsetsController();
    if(controller!=null) controller.setSystemBarsAppearance(dark ? 0 : android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS, android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS);
   } else { int flags=decor.getSystemUiVisibility(); decor.setSystemUiVisibility(dark ? flags & ~android.view.View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR : flags | android.view.View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR); }
   call.resolve();
  });
 }
 @PluginMethod public void save(PluginCall call) {
  String data = call.getString("data");
  if (data == null || data.length() > 10000000) { call.reject("Backup missing or too large."); return; }
  Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/json").putExtra(Intent.EXTRA_TITLE, call.getString("name", "backup.json"));
  try { startActivityForResult(call, intent, "saved"); } catch(Exception e) { call.reject("File picker unavailable."); }
 }
 @ActivityCallback private void saved(PluginCall call, ActivityResult result) {
  if(call == null) return;
  if(result.getResultCode()!=Activity.RESULT_OK || result.getData()==null || result.getData().getData()==null) { call.reject("Backup cancelled."); return; }
  getBridge().execute(() -> {
   try(OutputStream out=getContext().getContentResolver().openOutputStream(result.getData().getData(), "wt")) {
    if(out==null) throw new IOException();
    out.write(call.getString("data", "").getBytes(StandardCharsets.UTF_8));
    out.flush();
   } catch(Exception e) { call.reject("Could not save backup. Check storage and your connection."); return; }
   call.resolve();
  });
 }
 @PluginMethod public void open(PluginCall call) {
  Intent intent=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
  try { startActivityForResult(call,intent,"opened"); } catch(Exception e) { call.reject("File picker unavailable."); }
 }
 @ActivityCallback private void opened(PluginCall call, ActivityResult result) {
  if(call==null) return;
  if(result.getResultCode()!=Activity.RESULT_OK || result.getData()==null || result.getData().getData()==null) { call.reject("Restore selection cancelled."); return; }
  getBridge().execute(() -> {
   try(InputStream in=getContext().getContentResolver().openInputStream(result.getData().getData()); ByteArrayOutputStream out=new ByteArrayOutputStream()) {
    if(in==null) throw new IOException();
    byte[] buffer=new byte[8192]; int size;
    while((size=in.read(buffer))!=-1) { if(out.size()+size>10000000) throw new IOException(); out.write(buffer,0,size); }
    JSObject value=new JSObject(); value.put("data",out.toString("UTF-8")); call.resolve(value);
   } catch(Exception e) { call.reject("Could not read backup. Check the file size and your connection."); }
  });
 }
}
