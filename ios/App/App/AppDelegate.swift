import UIKit
import Capacitor

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {

    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        // Override point for customization after application launch.
        return true
    }

    func applicationWillResignActive(_ application: UIApplication) {
        // Sent when the application is about to move from active to inactive state. This can occur for certain types of temporary interruptions (such as an incoming phone call or SMS message) or when the user quits the application and it begins the transition to the background state.
        // Use this method to pause ongoing tasks, disable timers, and invalidate graphics rendering callbacks. Games should use this method to pause the game.
    }

    func applicationDidEnterBackground(_ application: UIApplication) {
        // Use this method to release shared resources, save user data, invalidate timers, and store enough application state information to restore your application to its current state in case it is terminated later.
        // If your application supports background execution, this method is called instead of applicationWillTerminate: when the user quits.
    }

    func applicationWillEnterForeground(_ application: UIApplication) {
        // Called as part of the transition from the background to the active state; here you can undo many of the changes made on entering the background.
    }

    func applicationDidBecomeActive(_ application: UIApplication) {
        // Restart any tasks that were paused (or not yet started) while the application was inactive. If the application was previously in the background, optionally refresh the user interface.
    }

    func applicationWillTerminate(_ application: UIApplication) {
        // Called when the application is about to terminate. Save data if appropriate. See also applicationDidEnterBackground:.
    }

    func application(_ app: UIApplication, open url: URL, options: [UIApplication.OpenURLOptionsKey: Any] = [:]) -> Bool {
        // Called when the app was launched with a url. Feel free to add additional processing here,
        // but if you want the App API to support tracking app url opens, make sure to keep this call
        return ApplicationDelegateProxy.shared.application(app, open: url, options: options)
    }

    func application(_ application: UIApplication, continue userActivity: NSUserActivity, restorationHandler: @escaping ([UIUserActivityRestoring]?) -> Void) -> Bool {
        // Called when the app was launched with an activity, including Universal Links.
        // Feel free to add additional processing here, but if you want the App API to support
        // tracking app url opens, make sure to keep this call
        return ApplicationDelegateProxy.shared.application(application, continue: userActivity, restorationHandler: restorationHandler)
    }

}

import SQLite3

class BillingViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(BillingDevice())
    }
}

@objc(BillingDevice)
class BillingDevice: CAPPlugin, CAPBridgedPlugin, UIDocumentPickerDelegate {
    let identifier = "BillingDevice"
    let jsName = "BillingDevice"
    let pluginMethods: [CAPPluginMethod] = ["load", "commit", "saveFile", "printPdf"].compactMap {
        CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise)
    }
    private var saveCall: CAPPluginCall?
    private var exportDirectory: URL?
    private enum StorageError: Error { case failed }
    private func database<T>(_ body: (OpaquePointer) throws -> T) throws -> T {
        let folder = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
        var handle: OpaquePointer?
        let result = sqlite3_open(folder.appendingPathComponent("billing.sqlite").path, &handle)
        defer { sqlite3_close(handle) }
        guard result == SQLITE_OK, let db = handle,
              sqlite3_exec(db,"CREATE TABLE IF NOT EXISTS records(id TEXT PRIMARY KEY NOT NULL,payload TEXT NOT NULL)",nil,nil,nil) == SQLITE_OK else { throw StorageError.failed }
        return try body(db)
    }
    @objc func load(_ call: CAPPluginCall) {
        do {
            let records = try database { db -> [String:String] in
                var statement: OpaquePointer?
                guard sqlite3_prepare_v2(db,"SELECT id,payload FROM records",-1,&statement,nil)==SQLITE_OK else {throw StorageError.failed}
                defer {sqlite3_finalize(statement)}
                var values=[String:String]()
                var result=sqlite3_step(statement)
                while result == SQLITE_ROW {
                    values[String(cString: sqlite3_column_text(statement,0))]=String(cString:sqlite3_column_text(statement,1))
                    result=sqlite3_step(statement)
                }
                guard result==SQLITE_DONE else {throw StorageError.failed}
                return values
            }
            call.resolve(["records":records])
        } catch {call.reject("Could not open billing records.")}
    }
    @objc func commit(_ call: CAPPluginCall) {
        guard let values=call.getObject("records") as? [String:String] else {call.reject("Invalid records.");return}
        do {
            try database { db in
                guard sqlite3_exec(db,"BEGIN IMMEDIATE",nil,nil,nil)==SQLITE_OK else {throw StorageError.failed}
                defer {if sqlite3_get_autocommit(db)==0 {sqlite3_exec(db,"ROLLBACK",nil,nil,nil)}}
                if call.getBool("replace")==true && sqlite3_exec(db,"DELETE FROM records",nil,nil,nil) != SQLITE_OK {throw StorageError.failed}
                var statement: OpaquePointer?
                guard sqlite3_prepare_v2(db,"INSERT OR REPLACE INTO records VALUES (?,?)",-1,&statement,nil)==SQLITE_OK else {throw StorageError.failed}
                defer {sqlite3_finalize(statement)}
                let transient=unsafeBitCast(-1,to:sqlite3_destructor_type.self)
                for (key,value) in values {
                    guard sqlite3_bind_text(statement,1,key,-1,transient)==SQLITE_OK,
                          sqlite3_bind_text(statement,2,value,-1,transient)==SQLITE_OK,
                          sqlite3_step(statement)==SQLITE_DONE else {throw StorageError.failed}
                    sqlite3_reset(statement)
                }
                guard sqlite3_exec(db,"COMMIT",nil,nil,nil)==SQLITE_OK else {throw StorageError.failed}
            }
            call.resolve()
        }catch{call.reject("Could not save billing records.")}
    }
    @objc func printPdf(_ call: CAPPluginCall) {
        guard let bytes=Data(base64Encoded:call.getString("base64") ?? "") else {call.reject("Invalid PDF.");return}
        DispatchQueue.main.async {
            let dialog=UIPrintInteractionController.shared
            let info=UIPrintInfo(dictionary:nil)
            info.jobName="Draft invoice"; info.outputType = .general
            dialog.printInfo=info; dialog.printingItem=bytes
            guard dialog.present(animated:true,completionHandler:{ _,_,error in
                if error != nil {call.reject("Printing failed.")}else{call.resolve()}
            }) else {call.reject("System printing unavailable."); return}
        }
    }
    @objc func saveFile(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard self.saveCall==nil, let vc=self.bridge?.viewController,
                  let data=Data(base64Encoded:call.getString("base64") ?? "") else {call.reject("Unable to export.");return}
            do {
                let dir=FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
                try FileManager.default.createDirectory(at:dir,withIntermediateDirectories:true)
                let name=URL(fileURLWithPath:call.getString("name") ?? "invoice.pdf").lastPathComponent
                let url=dir.appendingPathComponent(name)
                try data.write(to:url,options:.atomic)
                let picker=UIDocumentPickerViewController(forExporting:[url],asCopy:true)
                self.saveCall=call; self.exportDirectory=dir;picker.delegate=self;vc.present(picker,animated:true)
            }catch{call.reject("Could not export the file.")}
        }
    }
    func documentPicker(_ controller: UIDocumentPickerViewController,didPickDocumentsAt urls:[URL]) { saveCall?.resolve(); finishExport() }
    func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) { saveCall?.reject("Save cancelled."); finishExport() }
    private func finishExport() {if let dir=exportDirectory {try? FileManager.default.removeItem(at:dir)};exportDirectory=nil;saveCall=nil}
}
