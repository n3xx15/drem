; Recallo – Windows installer (NSIS)
; Per-user installation (no admin rights) into %LOCALAPPDATA%\Programs\Recallo.
; User data lives separately in %APPDATA%\Lernsystem and is never touched by updates.
; Build: makensis -DVERSION=1.0.0 -DNUMERIC_VERSION=1.0.0 installer/installer.nsi

Unicode true
SetCompressor /SOLID lzma
SetCompressorDictSize 64

!ifndef VERSION
  !define VERSION "0.0.0"
!endif
!ifndef NUMERIC_VERSION
  !define NUMERIC_VERSION "0.0.0"
!endif
!define APPNAME "Recallo"
!define EXENAME "Recallo.exe"
!define PUBLISHER "Recallo"
!define UNINSTKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APPNAME}"
!define SRCDIR "..\dist\win-unpacked"

Name "${APPNAME}"
OutFile "..\dist\Recallo-Setup-${VERSION}.exe"
InstallDir "$LOCALAPPDATA\Programs\${APPNAME}"
InstallDirRegKey HKCU "Software\${APPNAME}" "InstallDir"
RequestExecutionLevel user
BrandingText "${APPNAME} ${VERSION}"
ShowInstDetails nevershow
ShowUninstDetails nevershow

VIProductVersion "${NUMERIC_VERSION}.0"
VIAddVersionKey /LANG=1033 "ProductName" "${APPNAME}"
VIAddVersionKey /LANG=1033 "FileDescription" "${APPNAME} Setup"
VIAddVersionKey /LANG=1033 "FileVersion" "${VERSION}"
VIAddVersionKey /LANG=1033 "ProductVersion" "${VERSION}"
VIAddVersionKey /LANG=1033 "CompanyName" "${PUBLISHER}"
VIAddVersionKey /LANG=1033 "LegalCopyright" "${PUBLISHER}"

!include "MUI2.nsh"
!include "FileFunc.nsh"

!define MUI_ICON "..\build\icon.ico"
!define MUI_UNICON "..\build\icon.ico"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "$(WelcomeTitle)"
!define MUI_WELCOMEPAGE_TEXT "$(WelcomeText)"
!define MUI_FINISHPAGE_RUN "$INSTDIR\${EXENAME}"
!define MUI_FINISHPAGE_RUN_TEXT "$(RunNow)"
!define MUI_COMPONENTSPAGE_NODESC

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

; The first language is the fallback; NSIS selects the Windows UI language when available.
!insertmacro MUI_LANGUAGE "English"
!insertmacro MUI_LANGUAGE "German"

LangString WelcomeTitle ${LANG_ENGLISH} "Welcome to Recallo"
LangString WelcomeTitle ${LANG_GERMAN} "Willkommen bei Recallo"
LangString WelcomeText ${LANG_ENGLISH} "This wizard installs Recallo on your computer.$\r$\n$\r$\nLearn with the six-phase system – vocabulary, grammar and any other topic. Recallo works completely offline; all data stays on this computer.$\r$\n$\r$\nNo administrator rights are required."
LangString WelcomeText ${LANG_GERMAN} "Dieser Assistent installiert Recallo auf Ihrem Computer.$\r$\n$\r$\nLernen mit dem 6-Phasen-System – Vokabeln, Grammatik und beliebige Wissensthemen. Recallo arbeitet vollständig offline, alle Daten bleiben auf diesem Computer.$\r$\n$\r$\nFür die Installation sind keine Administratorrechte nötig."
LangString RunNow ${LANG_ENGLISH} "Start Recallo now"
LangString RunNow ${LANG_GERMAN} "Recallo jetzt starten"
LangString SecMainName ${LANG_ENGLISH} "Recallo (required)"
LangString SecMainName ${LANG_GERMAN} "Recallo (erforderlich)"
LangString SecDesktopName ${LANG_ENGLISH} "Desktop shortcut"
LangString SecDesktopName ${LANG_GERMAN} "Verknüpfung auf dem Desktop"
LangString AppRunning ${LANG_ENGLISH} "Recallo is still running. Please close it and click OK."
LangString AppRunning ${LANG_GERMAN} "Recallo ist noch geöffnet. Bitte schließen Sie es und klicken Sie dann auf OK."
LangString ShortcutExamples ${LANG_ENGLISH} "Example decks"
LangString ShortcutExamples ${LANG_GERMAN} "Beispiel-Karteien"
LangString ShortcutUninstall ${LANG_ENGLISH} "Uninstall Recallo"
LangString ShortcutUninstall ${LANG_GERMAN} "Recallo deinstallieren"
LangString DeleteData ${LANG_ENGLISH} "Also delete your decks and learning progress?$\r$\n$\r$\nChoose “No” if you want to reinstall Recallo later."
LangString DeleteData ${LANG_GERMAN} "Sollen auch Ihre Karteien und der Lernstand gelöscht werden?$\r$\n$\r$\nWählen Sie „Nein“, wenn Sie Recallo später wieder installieren möchten."

; ------------------------------------------------------------------
!macro CheckRunning
  FindWindow $0 "Chrome_WidgetWin_1" "${APPNAME}"
  StrCmp $0 0 +3
    MessageBox MB_OK|MB_ICONEXCLAMATION "$(AppRunning)"
    Goto -3
!macroend

Function .onInit
  !insertmacro CheckRunning
FunctionEnd

Section "$(SecMainName)" SecMain
  SectionIn RO
  SetOutPath "$INSTDIR"
  ; alte Programmdateien entfernen (Daten liegen getrennt in %APPDATA% und bleiben erhalten)
  RMDir /r "$INSTDIR\resources"
  RMDir /r "$INSTDIR\locales"
  File /r "${SRCDIR}\*.*"

  ; Remove files and shortcuts left by older versions before creating the current ones.
  Delete "$INSTDIR\Deinstallieren.exe"
  RMDir /r "$SMPROGRAMS\${APPNAME}"
  WriteUninstaller "$INSTDIR\Uninstall.exe"

  CreateDirectory "$SMPROGRAMS\${APPNAME}"
  CreateShortCut "$SMPROGRAMS\${APPNAME}\${APPNAME}.lnk" "$INSTDIR\${EXENAME}" "" "$INSTDIR\${EXENAME}" 0
  CreateShortCut "$SMPROGRAMS\${APPNAME}\$(ShortcutExamples).lnk" "$INSTDIR\resources\examples"
  CreateShortCut "$SMPROGRAMS\${APPNAME}\$(ShortcutUninstall).lnk" "$INSTDIR\Uninstall.exe"

  WriteRegStr HKCU "Software\${APPNAME}" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTKEY}" "DisplayName" "${APPNAME}"
  WriteRegStr HKCU "${UNINSTKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINSTKEY}" "Publisher" "${PUBLISHER}"
  WriteRegStr HKCU "${UNINSTKEY}" "DisplayIcon" "$INSTDIR\${EXENAME},0"
  WriteRegStr HKCU "${UNINSTKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTKEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "${UNINSTKEY}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegDWORD HKCU "${UNINSTKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTKEY}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  IntFmt $0 "0x%08X" $0
  WriteRegDWORD HKCU "${UNINSTKEY}" "EstimatedSize" "$0"
SectionEnd

Section "$(SecDesktopName)" SecDesktop
  CreateShortCut "$DESKTOP\${APPNAME}.lnk" "$INSTDIR\${EXENAME}" "" "$INSTDIR\${EXENAME}" 0
SectionEnd

; ------------------------------------------------------------------
Function un.onInit
  !insertmacro CheckRunning
FunctionEnd

Section "Uninstall"
  Delete "$DESKTOP\${APPNAME}.lnk"
  RMDir /r "$SMPROGRAMS\${APPNAME}"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "${UNINSTKEY}"
  DeleteRegKey HKCU "Software\${APPNAME}"

  IfSilent done
  MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "$(DeleteData)" \
    IDNO done
  RMDir /r "$APPDATA\Lernsystem"
  done:
SectionEnd
