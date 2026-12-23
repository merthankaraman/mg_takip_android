package com.mgtakip.app;

import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Local SQLite bridge for the Android app. Schema migrations are owned by the JS
 * data layer; this plugin only serialises queries on one background thread.
 */
@CapacitorPlugin(name = "MgtLocalDb")
public class MgtLocalDbPlugin extends Plugin {

    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private SQLiteDatabase database;

    private static class DatabaseHelper extends SQLiteOpenHelper {
        DatabaseHelper(android.content.Context context) {
            super(context, "mgtakip-mobile.db", null, 1);
        }

        @Override
        public void onCreate(SQLiteDatabase db) {
            // Tables are created by the JS migrations so the schema stays versioned with the app.
        }

        @Override
        public void onUpgrade(SQLiteDatabase db, int oldVersion, int newVersion) {
            // Migrations are handled by the JS data layer (PRAGMA user_version).
        }
    }

    @Override
    public void load() {
        DatabaseHelper helper = new DatabaseHelper(getContext());
        database = helper.getWritableDatabase();
        database.enableWriteAheadLogging();
    }

    @Override
    protected void handleOnDestroy() {
        executor.shutdownNow();
        if (database != null && database.isOpen()) database.close();
    }

    private Object[] parseArgs(JSONObject data) {
        JSONArray array = data.optJSONArray("params");
        if (array == null) return new Object[0];
        Object[] out = new Object[array.length()];
        for (int i = 0; i < array.length(); i++) {
            Object value = array.opt(i);
            out[i] = value == JSONObject.NULL ? null : value;
        }
        return out;
    }

    private String[] stringArgs(Object[] args) {
        String[] out = new String[args.length];
        for (int i = 0; i < args.length; i++) {
            out[i] = args[i] == null ? null : String.valueOf(args[i]);
        }
        return out;
    }

    @PluginMethod
    public void execute(PluginCall call) {
        String sql = call.getString("sql");
        if (sql == null || sql.trim().isEmpty()) {
            call.reject("SQL gerekli.");
            return;
        }
        Object[] args = parseArgs(call.getData());
        executor.execute(() -> {
            try {
                database.execSQL(sql, args);
                call.resolve();
            } catch (Exception error) {
                call.reject(error.getMessage(), error);
            }
        });
    }

    @PluginMethod
    public void query(PluginCall call) {
        String sql = call.getString("sql");
        if (sql == null || sql.trim().isEmpty()) {
            call.reject("SQL gerekli.");
            return;
        }
        Object[] args = parseArgs(call.getData());
        executor.execute(() -> {
            try (Cursor cursor = database.rawQuery(sql, stringArgs(args))) {
                JSArray rows = new JSArray();
                String[] columns = cursor.getColumnNames();
                while (cursor.moveToNext()) {
                    JSObject row = new JSObject();
                    for (int i = 0; i < columns.length; i++) {
                        switch (cursor.getType(i)) {
                            case Cursor.FIELD_TYPE_NULL:
                                row.put(columns[i], JSONObject.NULL);
                                break;
                            case Cursor.FIELD_TYPE_INTEGER:
                                row.put(columns[i], cursor.getLong(i));
                                break;
                            case Cursor.FIELD_TYPE_FLOAT:
                                row.put(columns[i], cursor.getDouble(i));
                                break;
                            case Cursor.FIELD_TYPE_BLOB:
                                row.put(columns[i], android.util.Base64.encodeToString(cursor.getBlob(i), android.util.Base64.NO_WRAP));
                                break;
                            default:
                                row.put(columns[i], cursor.getString(i));
                                break;
                        }
                    }
                    rows.put(row);
                }
                JSObject result = new JSObject();
                result.put("rows", rows);
                call.resolve(result);
            } catch (Exception error) {
                call.reject(error.getMessage(), error);
            }
        });
    }

    @PluginMethod
    public void batch(PluginCall call) {
        JSONArray statements = call.getData().optJSONArray("statements");
        if (statements == null) {
            call.reject("statements gerekli.");
            return;
        }
        executor.execute(() -> {
            try {
                database.beginTransaction();
                try {
                    for (int i = 0; i < statements.length(); i++) {
                        JSONObject item = statements.optJSONObject(i);
                        if (item == null) continue;
                        String sql = item.optString("sql", "");
                        if (sql.trim().isEmpty()) continue;
                        JSONArray rawParams = item.optJSONArray("params");
                        Object[] params = new Object[rawParams == null ? 0 : rawParams.length()];
                        for (int j = 0; j < params.length; j++) {
                            Object value = rawParams.opt(j);
                            params[j] = value == JSONObject.NULL ? null : value;
                        }
                        database.execSQL(sql, params);
                    }
                    database.setTransactionSuccessful();
                } finally {
                    database.endTransaction();
                }
                call.resolve();
            } catch (Exception error) {
                call.reject(error.getMessage(), error);
            }
        });
    }
}
