package com.mgtakip.app;

import androidx.annotation.NonNull;

import com.android.billingclient.api.BillingClient;
import com.android.billingclient.api.BillingClientStateListener;
import com.android.billingclient.api.BillingFlowParams;
import com.android.billingclient.api.BillingResult;
import com.android.billingclient.api.PendingPurchasesParams;
import com.android.billingclient.api.ProductDetails;
import com.android.billingclient.api.Purchase;
import com.android.billingclient.api.PurchasesUpdatedListener;
import com.android.billingclient.api.QueryProductDetailsParams;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * Minimal Google Play Billing bridge for the MG Takip Android shell.
 * Purchases are verified and acknowledged on the server; the admin still opens
 * the member manually from /billing after the Telegram notification.
 */
@CapacitorPlugin(name = "MgtBilling")
public class MgtBillingPlugin extends Plugin implements PurchasesUpdatedListener {
    private BillingClient billingClient;
    private boolean connecting = false;
    private final List<PluginCall> pendingSetupCalls = new ArrayList<>();
    private final List<Runnable> pendingActions = new ArrayList<>();
    private PluginCall pendingPurchaseCall;

    @Override
    public void load() {
        billingClient = BillingClient.newBuilder(getContext())
                .setListener(this)
                .enablePendingPurchases(PendingPurchasesParams.newBuilder().build())
                .build();
    }

    @PluginMethod
    public void getProducts(PluginCall call) {
        withBilling(call, () -> {
            JSArray ids = call.getArray("productIds");
            List<String> productIds = new ArrayList<>();
            if (ids != null) {
                for (int i = 0; i < ids.length(); i++) {
                    try {
                        String id = ids.getString(i);
                        if (id != null && !id.isEmpty()) productIds.add(id);
                    } catch (Exception ignored) {
                        // Skip malformed entries.
                    }
                }
            }
            if (productIds.isEmpty()) {
                call.reject("productIds gerekli");
                return;
            }
            queryProducts(call, productIds);
        });
    }

    private void queryProducts(PluginCall call, List<String> productIds) {
        List<QueryProductDetailsParams.Product> products = new ArrayList<>();
        for (String productId : productIds) {
            products.add(QueryProductDetailsParams.Product.newBuilder()
                    .setProductId(productId)
                    .setProductType(BillingClient.ProductType.INAPP)
                    .build());
        }
        QueryProductDetailsParams params = QueryProductDetailsParams.newBuilder()
                .setProductList(products)
                .build();
        billingClient.queryProductDetailsAsync(params, (billingResult, productDetailsResult) -> {
            if (billingResult.getResponseCode() != BillingClient.BillingResponseCode.OK) {
                call.reject(messageFor(billingResult));
                return;
            }
            JSArray list = new JSArray();
            List<ProductDetails> found =
                    productDetailsResult != null ? productDetailsResult.getProductDetailsList() : null;
            if (found != null) {
                for (ProductDetails details : found) {
                    JSObject item = new JSObject();
                    item.put("productId", details.getProductId());
                    item.put("title", details.getTitle());
                    item.put("description", details.getDescription() != null ? details.getDescription() : "");
                    item.put("price", firstPrice(details));
                    list.put(item);
                }
            }
            JSObject result = new JSObject();
            result.put("products", list);
            call.resolve(result);
        });
    }

    @PluginMethod
    public void purchase(PluginCall call) {
        String productId = call.getString("productId");
        String accountId = call.getString("obfuscatedAccountId");
        if (productId == null || productId.isEmpty()) {
            call.reject("productId gerekli");
            return;
        }
        withBilling(call, () -> {
            QueryProductDetailsParams.Product product = QueryProductDetailsParams.Product.newBuilder()
                    .setProductId(productId)
                    .setProductType(BillingClient.ProductType.INAPP)
                    .build();
            QueryProductDetailsParams params = QueryProductDetailsParams.newBuilder()
                    .setProductList(Collections.singletonList(product))
                    .build();
            billingClient.queryProductDetailsAsync(params, (billingResult, productDetailsResult) -> {
                if (billingResult.getResponseCode() != BillingClient.BillingResponseCode.OK) {
                    call.reject(messageFor(billingResult));
                    return;
                }
                ProductDetails details = null;
                List<ProductDetails> found =
                        productDetailsResult != null ? productDetailsResult.getProductDetailsList() : null;
                if (found != null) {
                    for (ProductDetails item : found) {
                        if (productId.equals(item.getProductId())) {
                            details = item;
                            break;
                        }
                    }
                }
                if (details == null) {
                    call.reject("Google Play ürünü bulunamadı: " + productId);
                    return;
                }
                if (pendingPurchaseCall != null) {
                    call.reject("Zaten açık bir satın alma işlemi var.");
                    return;
                }

                BillingFlowParams.ProductDetailsParams.Builder productParams =
                        BillingFlowParams.ProductDetailsParams.newBuilder()
                                .setProductDetails(details);

                BillingFlowParams.Builder flow = BillingFlowParams.newBuilder()
                        .setProductDetailsParamsList(Collections.singletonList(productParams.build()));
                if (accountId != null && !accountId.isEmpty()) {
                    flow.setObfuscatedAccountId(accountId);
                }

                pendingPurchaseCall = call;
                BillingResult launch = billingClient.launchBillingFlow(getActivity(), flow.build());
                if (launch.getResponseCode() != BillingClient.BillingResponseCode.OK) {
                    pendingPurchaseCall = null;
                    call.reject(messageFor(launch));
                }
            });
        });
    }

    @Override
    public void onPurchasesUpdated(@NonNull BillingResult billingResult, List<Purchase> purchases) {
        PluginCall call = pendingPurchaseCall;
        pendingPurchaseCall = null;
        if (call == null) return;
        int code = billingResult.getResponseCode();
        if (code == BillingClient.BillingResponseCode.USER_CANCELED) {
            JSObject cancelled = new JSObject();
            cancelled.put("cancelled", true);
            call.resolve(cancelled);
            return;
        }
        if (code != BillingClient.BillingResponseCode.OK || purchases == null || purchases.isEmpty()) {
            call.reject(messageFor(billingResult));
            return;
        }
        Purchase purchase = purchases.get(0);
        JSObject result = new JSObject();
        result.put("productId", purchase.getProducts().isEmpty() ? "" : purchase.getProducts().get(0));
        result.put("purchaseToken", purchase.getPurchaseToken());
        result.put("orderId", purchase.getOrderId());
        result.put("packageName", purchase.getPackageName());
        call.resolve(result);
    }

    private void withBilling(PluginCall call, Runnable action) {
        if (billingClient.isReady()) {
            action.run();
            return;
        }
        pendingSetupCalls.add(call);
        pendingActions.add(action);
        if (connecting) return;
        connecting = true;
        billingClient.startConnection(new BillingClientStateListener() {
            @Override
            public void onBillingSetupFinished(@NonNull BillingResult billingResult) {
                connecting = false;
                List<PluginCall> calls = new ArrayList<>(pendingSetupCalls);
                List<Runnable> actions = new ArrayList<>(pendingActions);
                pendingSetupCalls.clear();
                pendingActions.clear();
                if (billingResult.getResponseCode() == BillingClient.BillingResponseCode.OK) {
                    for (Runnable runnable : actions) runnable.run();
                } else {
                    for (PluginCall pending : calls) pending.reject(messageFor(billingResult));
                }
            }

            @Override
            public void onBillingServiceDisconnected() {
                connecting = false;
            }
        });
    }

    private String messageFor(BillingResult result) {
        String debug = result.getDebugMessage();
        return debug != null && !debug.isEmpty()
                ? debug
                : "Google Play faturalandırma hatası (kod " + result.getResponseCode() + ")";
    }

    private String firstPrice(ProductDetails details) {
        ProductDetails.OneTimePurchaseOfferDetails oneTime =
                details.getOneTimePurchaseOfferDetails();
        if (oneTime != null) {
            String price = oneTime.getFormattedPrice();
            if (price != null && !price.isEmpty()) return price;
        }
        List<ProductDetails.SubscriptionOfferDetails> offers = details.getSubscriptionOfferDetails();
        if (offers == null || offers.isEmpty()) return "";
        List<ProductDetails.PricingPhase> phases =
                offers.get(0).getPricingPhases().getPricingPhaseList();
        if (phases == null || phases.isEmpty()) return "";
        return phases.get(0).getFormattedPrice();
    }
}
