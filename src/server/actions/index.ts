import "server-only";
import * as adjust from "./adjust";
import * as bills from "./bills";
import * as delivery from "./delivery";
import * as entries from "./entries";
import * as importing from "./import";
import * as money from "./money";
import * as people from "./people";
import * as purchases from "./purchases";
import * as stock from "./stock";

/** Every change the app can make. The browser calls these by name through /api/do/[name]. */
export const actions = {
  saveBill: bills.saveBill, holdBill: bills.holdBill, dropHeld: bills.dropHeld, askOwner: bills.askOwner, decideApproval: bills.decideApproval,
  cancelBill: bills.cancelBill, returnItems: bills.returnItems,
  savePayments: money.savePayments, cancelPayment: money.cancelPayment, closeDay: money.closeDay,
  saveEntry: entries.saveEntry, cancelEntry: entries.cancelEntry, tickEntry: entries.tickEntry, moveCheque: entries.moveCheque, saveStaff: entries.saveStaff,
  saveDirect: adjust.saveDirect, changeBalance: adjust.changeBalance, cancelAdjustment: adjust.cancelAdjustment,
  saveProduct: stock.saveProduct, setProductActive: stock.setProductActive, correctStock: stock.correctStock,
  savePurchase: purchases.savePurchase, saveCosts: purchases.saveCosts, cancelPurchase: purchases.cancelPurchase, returnPurchase: purchases.returnPurchase,
  saveDelivery: delivery.saveDelivery, saveDriver: delivery.saveDriver,
  saveCustomer: people.saveCustomer, saveSupplier: people.saveSupplier, saveWorker: people.saveWorker, changeMySecrets: people.changeMySecrets,
  makeDeviceCode: people.makeDeviceCode, removeDevice: people.removeDevice, saveShop: people.saveShop,
  importSheet: importing.importSheet,
};
export type Actions = typeof actions;
