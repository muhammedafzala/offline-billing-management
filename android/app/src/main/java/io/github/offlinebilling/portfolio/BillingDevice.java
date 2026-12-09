package io.github.offlinebilling.portfolio;

import android.app.Activity;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.ParcelFileDescriptor;
import android.print.*;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.*;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.OutputStream;
import java.util.Iterator;

@CapacitorPlugin(name="BillingDevice")
public class BillingDevice extends Plugin {
    private SQLiteDatabase database() {
        SQLiteDatabase db=getContext().openOrCreateDatabase("billing.db",Context.MODE_PRIVATE,null);
        db.execSQL("CREATE TABLE IF NOT EXISTS records (id TEXT PRIMARY KEY NOT NULL, payload TEXT NOT NULL)");
        return db;
    }
    @PluginMethod public void load(PluginCall call) {
        try(SQLiteDatabase db=database(); Cursor rows=db.rawQuery("SELECT id,payload FROM records",null)){
            JSObject records=new JSObject();
            while(rows.moveToNext()) records.put(rows.getString(0),rows.getString(1));
            call.resolve(new JSObject().put("records",records));
        } catch(Exception e){call.reject("Could not open billing records.");}
    }
    @PluginMethod public void commit(PluginCall call) {
        try(SQLiteDatabase db=database()){
            db.beginTransaction();
            try {
                if(call.getBoolean("replace",false)) db.delete("records",null,null);
                JSObject records=call.getObject("records");
                for(Iterator<String> it=records.keys();it.hasNext();){
                    String key=it.next();
                    ContentValues v=new ContentValues();
                    v.put("id",key);v.put("payload",records.getString(key));
                    if(db.insertWithOnConflict("records",null,v,SQLiteDatabase.CONFLICT_REPLACE)<0) throw new IllegalStateException();
                }
                db.setTransactionSuccessful();
            } finally { db.endTransaction(); }
            call.resolve();
        } catch(Exception e){call.reject("Could not save billing records.");}
    }
    @PluginMethod public void saveFile(PluginCall call) {
        Intent intent=new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
            .setType(call.getString("mime")).putExtra(Intent.EXTRA_TITLE,call.getString("name"));
        startActivityForResult(call,intent,"saved");
    }
    @ActivityCallback private void saved(PluginCall call,ActivityResult result){
        if(call==null)return;
        if(result.getResultCode()!=Activity.RESULT_OK || result.getData()==null){call.reject("Save cancelled.");return;}
        try(OutputStream stream=getContext().getContentResolver().openOutputStream(result.getData().getData(),"wt")){
            stream.write(Base64.decode(call.getString("base64"),Base64.DEFAULT));call.resolve();
        }catch(Exception e){call.reject("Could not save the file.");}
    }
    @PluginMethod public void printPdf(PluginCall call){
        byte[] bytes=Base64.decode(call.getString("base64"),Base64.DEFAULT);
        getActivity().runOnUiThread(()->{
            try{
                PrintManager manager=(PrintManager)getActivity().getSystemService(Context.PRINT_SERVICE);
                manager.print("Draft invoice",new PrintDocumentAdapter(){
                    @Override public void onLayout(PrintAttributes oldAttrs,PrintAttributes newAttrs,CancellationSignal cancel,
                        LayoutResultCallback cb,Bundle extras){
                        if(cancel.isCanceled()){cb.onLayoutCancelled();return;}
                        cb.onLayoutFinished(new PrintDocumentInfo.Builder("invoice.pdf").setContentType(PrintDocumentInfo.CONTENT_TYPE_DOCUMENT).build(),false);
                    }
                    @Override public void onWrite(PageRange[] pages,ParcelFileDescriptor dest,CancellationSignal cancel,WriteResultCallback cb){
                        try(OutputStream stream=new ParcelFileDescriptor.AutoCloseOutputStream(dest)){
                            if(cancel.isCanceled()){cb.onWriteCancelled();return;}
                            stream.write(bytes);cb.onWriteFinished(new PageRange[]{PageRange.ALL_PAGES});
                        }catch(Exception e){cb.onWriteFailed("Could not spool invoice.");}
                    }
                },new PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).setMinMargins(PrintAttributes.Margins.NO_MARGINS).build());
                call.resolve();
            }catch(Exception e){call.reject("System printing is unavailable.");}
        });
    }
}
