; Standard native NSIS installer (avoids bundling the 144 MB second Electron
; runtime from installer.nsh while keeping Polyhedron's icon and artwork).
!macro customWelcomePage
  !define MUI_WELCOMEPAGE_TITLE "Welcome to Polyhedron"
  !define MUI_WELCOMEPAGE_TEXT "Translate and manage your Baldur's Gate 3 and Divinity localization projects.$\r$\n$\r$\nSetup will install Polyhedron for your Windows account. Existing workspace data is kept."
  !insertmacro MUI_PAGE_WELCOME
!macroend
