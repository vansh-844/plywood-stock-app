import "server-only";
import * as bills from "./bills";
import * as importing from "./import";
import * as money from "./money";
import * as people from "./people";
import * as stock from "./stock";

/** Every change the app can make. The browser calls these by name through /api/do/[name]. */
export const actions = {
  saveBill: bills.saveBill, holdBill: bills.holdBill, dropHeld: bills.dropHeld, askOwner: bills.askOwner, decideApproval: bills.decideApproval,
  cancelBill: bills.cancelBill, returnItems: bills.returnItems,
  savePayments: money.savePayments, cancelPayment: money.cancelPayment, closeDay: money.closeDay,
  saveProduct: stock.saveProduct, setProductActive: stock.setProductActive, correctStock: stock.correctStock,
  saveGoodsIn: stock.saveGoodsIn, saveCosts: stock.saveCosts, cancelGoodsIn: stock.cancelGoodsIn,
  saveCustomer: people.saveCustomer, saveSupplier: people.saveSupplier, saveWorker: people.saveWorker, changeMySecrets: people.changeMySecrets,
  makeDeviceCode: people.makeDeviceCode, removeDevice: people.removeDevice, saveShop: people.saveShop,
  importSheet: importing.importSheet,
};
export type Actions = typeof actions;
