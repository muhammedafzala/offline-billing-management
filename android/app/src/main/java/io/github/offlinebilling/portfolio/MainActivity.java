package io.github.offlinebilling.portfolio;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override public void onCreate(Bundle state) {
        registerPlugin(BillingDevice.class);
        super.onCreate(state);
    }
}
