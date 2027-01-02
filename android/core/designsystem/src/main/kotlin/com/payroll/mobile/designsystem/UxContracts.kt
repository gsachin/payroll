package com.payroll.mobile.designsystem

import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.ui.Modifier

/** Root screen modifier: avoids system bars and keeps the keyboard from covering inputs. */
fun Modifier.payrollSafeArea(): Modifier = this
    .safeDrawingPadding()
    .imePadding()

fun Modifier.payrollStatusBarPadding(): Modifier = this.statusBarsPadding()

fun Modifier.payrollNavigationBarPadding(): Modifier = this.navigationBarsPadding()

private fun LocalizedText(en: String, hi: String, language: AppLanguage): String =
    if (language == AppLanguage.HI) hi else en

// Additional shared UX strings kept beside the main bundle so older call sites remain compatible.
val PayrollStrings.serverUrlLabel: String
    get() = LocalizedText("Server URL", "सर्वर URL", language)
val PayrollStrings.serverUrlHelper: String
    get() = LocalizedText(
        "Environment to connect, for example http://10.0.2.2:3100/api/mobile/v1/",
        "कनेक्ट करने का वातावरण, उदाहरण http://10.0.2.2:3100/api/mobile/v1/",
        language,
    )
val PayrollStrings.saveServerUrl: String
    get() = LocalizedText("Save server URL", "सर्वर URL सहेजें", language)
val PayrollStrings.chatsTab: String
    get() = LocalizedText("Chats", "चैट", language)
val PayrollStrings.activityTab: String
    get() = LocalizedText("Activity", "गतिविधि", language)
val PayrollStrings.toolsTab: String
    get() = LocalizedText("Tools", "टूल्स", language)
val PayrollStrings.meTab: String
    get() = LocalizedText("Me", "मेरा", language)
val PayrollStrings.overviewTitle: String
    get() = LocalizedText("Business overview", "व्यवसाय अवलोकन", language)
val PayrollStrings.overviewEmpty: String
    get() = LocalizedText("No overview figures for this period.", "इस अवधि के लिए कोई अवलोकन आंकड़ा नहीं।", language)
val PayrollStrings.attendanceReportTitle: String
    get() = LocalizedText("Attendance report", "उपस्थिति रिपोर्ट", language)
val PayrollStrings.correctDayTitle: String
    get() = LocalizedText("Correct a day", "दिन सुधारें", language)
val PayrollStrings.dayHistoryTitle: String
    get() = LocalizedText("Change history", "परिवर्तन इतिहास", language)
val PayrollStrings.exportReport: String
    get() = LocalizedText("Export report", "रिपोर्ट निर्यात करें", language)
val PayrollStrings.reasonLabel: String
    get() = LocalizedText("Reason", "कारण", language)
val PayrollStrings.versionLabelText: String
    get() = LocalizedText("Version", "संस्करण", language)
val PayrollStrings.submitCorrection: String
    get() = LocalizedText("Submit correction", "सुधार जमा करें", language)
val PayrollStrings.lockedDayNotice: String
    get() = LocalizedText("This day is locked. Identity confirmation is required before the correction is sent.", "यह दिन लॉक है। सुधार भेजने से पहले पहचान की पुष्टि आवश्यक है।", language)
val PayrollStrings.useBiometric: String
    get() = LocalizedText("Use biometric", "बायोमेट्रिक उपयोग करें", language)
val PayrollStrings.usePinInstead: String
    get() = LocalizedText("Use PIN instead", "इसके बजाय पिन उपयोग करें", language)
val PayrollStrings.biometricPromptTitle: String
    get() = LocalizedText("Confirm your identity", "अपनी पहचान की पुष्टि करें", language)
val PayrollStrings.biometricPromptSubtitle: String
    get() = LocalizedText("Use your fingerprint or face to approve this action.", "इस कार्रवाई को स्वीकृत करने के लिए अपना फ़िंगरप्रिंट या चेहरा उपयोग करें।", language)
val PayrollStrings.biometricUnavailable: String
    get() = LocalizedText("Biometric is not available. Use your PIN instead.", "बायोमेट्रिक उपलब्ध नहीं है। इसके बजाय अपना पिन उपयोग करें।", language)
val PayrollStrings.sharedDeviceBiometricOff: String
    get() = LocalizedText("Biometric is off on a shared device. Use your PIN.", "साझा डिवाइस पर बायोमेट्रिक बंद है। अपना पिन उपयोग करें।", language)
val PayrollStrings.enterPin: String
    get() = LocalizedText("Enter your 4-digit PIN.", "अपना 4 अंकों का पिन दर्ज करें।", language)
val PayrollStrings.amountHidden: String
    get() = LocalizedText("Amounts hidden by default. Tap Show amounts to view.", "राशियाँ डिफ़ॉल्ट रूप से छिपी हैं। देखने के लिए राशि दिखाएँ दबाएँ।", language)
val PayrollStrings.notAuthorizedTool: String
    get() = LocalizedText("You do not have permission to perform this action.", "आपको यह कार्रवाई करने की अनुमति नहीं है।", language)
val PayrollStrings.openTool: String
    get() = LocalizedText("Open", "खोलें", language)
val PayrollStrings.savedOffline: String
    get() = LocalizedText("Saved offline. It will sync when the connection returns.", "ऑफ़लाइन सहेजा गया। कनेक्शन लौटने पर सिंक होगा।", language)
val PayrollStrings.confirmIdentity: String
    get() = LocalizedText("Confirm your identity to continue.", "जारी रखने के लिए अपनी पहचान की पुष्टि करें।", language)
val PayrollStrings.overviewLoadFailed: String
    get() = LocalizedText("Could not load the business overview. Try again.", "व्यवसाय अवलोकन लोड नहीं हो सका। फिर प्रयास करें।", language)
val PayrollStrings.overviewDateLabel: String
    get() = LocalizedText("Today", "आज", language)
val PayrollStrings.headcountLabel: String
    get() = LocalizedText("Headcount", "कुल कर्मचारी", language)
val PayrollStrings.presentTodayLabel: String
    get() = LocalizedText("Present today", "आज उपस्थित", language)
val PayrollStrings.unmarkedTodayLabel: String
    get() = LocalizedText("Unmarked today", "आज चिह्नित नहीं", language)
val PayrollStrings.activeProjectsLabel: String
    get() = LocalizedText("Active projects", "सक्रिय परियोजनाएँ", language)
val PayrollStrings.invoicedThisMonthLabel: String
    get() = LocalizedText("Invoiced this month", "इस माह बिल", language)
val PayrollStrings.waitingRequestsLabel: String
    get() = LocalizedText("Waiting requests", "प्रतीक्षारत अनुरोध", language)
val PayrollStrings.reportEmpty: String
    get() = LocalizedText("No attendance rows for this month.", "इस माह के लिए कोई उपस्थिति पंक्ति नहीं।", language)
val PayrollStrings.monthLabelText: String
    get() = LocalizedText("Month", "माह", language)
val PayrollStrings.monthExample: String
    get() = LocalizedText("For example Dec 2026", "उदाहरण दिसंबर 2026", language)
val PayrollStrings.projectOptional: String
    get() = LocalizedText("Project ID (optional)", "परियोजना आईडी (वैकल्पिक)", language)
val PayrollStrings.loadReport: String
    get() = LocalizedText("Load report", "रिपोर्ट लोड करें", language)
val PayrollStrings.reportExported: String
    get() = LocalizedText("Report export requested.", "रिपोर्ट निर्यात अनुरोध भेजा गया।", language)
val PayrollStrings.dayIdLabel: String
    get() = LocalizedText("Attendance day ID", "उपस्थिति दिन आईडी", language)
val PayrollStrings.loadHistory: String
    get() = LocalizedText("Load history", "इतिहास लोड करें", language)
val PayrollStrings.historyEmpty: String
    get() = LocalizedText("No changes recorded for this day.", "इस दिन के लिए कोई परिवर्तन दर्ज नहीं।", language)
val PayrollStrings.statusLabel: String
    get() = LocalizedText("Status", "स्थिति", language)
val PayrollStrings.nightShiftLabel: String
    get() = LocalizedText("Night shift", "रात्रि पाली", language)
val PayrollStrings.saveCorrection: String
    get() = LocalizedText("Save correction", "सुधार सहेजें", language)
val PayrollStrings.correctionSaved: String
    get() = LocalizedText("Correction saved by the server.", "सुधार सर्वर द्वारा सहेजा गया।", language)
val PayrollStrings.payEffectLabel: String
    get() = LocalizedText("Pay effect", "वेतन प्रभाव", language)
val PayrollStrings.billEffectLabel: String
    get() = LocalizedText("Bill effect", "बिल प्रभाव", language)
val PayrollStrings.historyActorLabel: String
    get() = LocalizedText("By", "द्वारा", language)
val PayrollStrings.verifyPinToContinue: String
    get() = LocalizedText("Verify your PIN", "अपना पिन सत्यापित करें", language)
