#!/usr/bin/env python3
"""Adds the three iPhone extensions (texts, calls, share) to ios/App/App.xcodeproj.
Run once from mobile/: python3 scripts/add-ios-extensions.py  (safe to re-run: it skips if already added)."""
import hashlib, os, plistlib, sys

HERE = os.path.dirname(os.path.abspath(__file__))
IOS = os.path.join(HERE, "..", "ios")
PBX = os.path.join(IOS, "App", "App.xcodeproj", "project.pbxproj")

PROJECT = "504EC2FC1FED79650016851F"
APP_TARGET = "504EC3031FED79650016851F"
MAIN_GROUP = "504EC2FB1FED79650016851F"
PRODUCTS = "504EC3051FED79650016851F"
CHECK_REF = "5D8D5384A2D448AABE805055"  # ../../ScamOwlShared/ScamOwlCheck.swift (in the App group)

EXTS = [
    dict(name="ScamOwlTexts", bid="app.scamowl.texts", src="MessageFilterExtension.swift", rules=True,
         display="ScamOwl Texts",
         ext={"NSExtensionPointIdentifier": "com.apple.identitylookup.message-filter",
              "NSExtensionPrincipalClass": "$(PRODUCT_MODULE_NAME).MessageFilterExtension"}),
    dict(name="ScamOwlCalls", bid="app.scamowl.calls", src="CallDirectoryHandler.swift", rules=False,
         display="ScamOwl",
         ext={"NSExtensionPointIdentifier": "com.apple.callkit.call-directory",
              "NSExtensionPrincipalClass": "$(PRODUCT_MODULE_NAME).CallDirectoryHandler"}),
    dict(name="ScamOwlShare", bid="app.scamowl.share", src="ShareViewController.swift", rules=True,
         display="ScamOwl",
         ext={"NSExtensionPointIdentifier": "com.apple.share-services",
              "NSExtensionPrincipalClass": "$(PRODUCT_MODULE_NAME).ShareViewController",
              "NSExtensionAttributes": {"NSExtensionActivationRule": {
                  "NSExtensionActivationSupportsText": True,
                  "NSExtensionActivationSupportsWebURLWithMaxCount": 1}}}),
]

def uid(*parts):
    return hashlib.md5("|".join(("scamowl",) + parts).encode()).hexdigest()[:24].upper()

def write_plists():
    ent = os.path.join(IOS, "ScamOwlShared", "ScamOwlExtension.entitlements")
    with open(ent, "wb") as f:
        plistlib.dump({"com.apple.security.application-groups": ["group.app.scamowl"]}, f)
    for e in EXTS:
        info = {
            "CFBundleDevelopmentRegion": "$(DEVELOPMENT_LANGUAGE)",
            "CFBundleDisplayName": e["display"],
            "CFBundleExecutable": "$(EXECUTABLE_NAME)",
            "CFBundleIdentifier": "$(PRODUCT_BUNDLE_IDENTIFIER)",
            "CFBundleInfoDictionaryVersion": "6.0",
            "CFBundleName": "$(PRODUCT_NAME)",
            "CFBundlePackageType": "$(PRODUCT_BUNDLE_PACKAGE_TYPE)",
            "CFBundleShortVersionString": "$(MARKETING_VERSION)",
            "CFBundleVersion": "$(CURRENT_PROJECT_VERSION)",
            "NSExtension": e["ext"],
        }
        with open(os.path.join(IOS, e["name"], "Info.plist"), "wb") as f:
            plistlib.dump(info, f)

def add(s, section, text):
    end = f"/* End {section} section */"
    if end not in s:
        s = s.replace("/* Begin PBXFileReference section */",
                      f"/* Begin {section} section */\n{end}\n\n/* Begin PBXFileReference section */", 1)
    return s.replace(end, text + end, 1)

def insert_list(s, anchor_start, item):
    """Add `item` to the first `( ... );` list that follows anchor_start."""
    i = s.index(anchor_start)
    j = s.index(");", i)
    return s[:j] + item + "\t\t\t" + s[j:]

def main():
    s = open(PBX).read()
    if "ScamOwlTexts.appex" in s:
        print("Extensions already added."); return
    write_plists()
    RULES_REF, ENT_REF, SHARED_GRP = uid("rulesref"), uid("entref"), uid("sharedgrp")
    EMBED = uid("embedphase")
    s = add(s, "PBXFileReference",
            f'\t\t{RULES_REF} /* scamowl-rules.js */ = {{isa = PBXFileReference; lastKnownFileType = sourcecode.javascript; path = "scamowl-rules.js"; sourceTree = "<group>"; }};\n'
            f'\t\t{ENT_REF} /* ScamOwlExtension.entitlements */ = {{isa = PBXFileReference; lastKnownFileType = text.plist.entitlements; path = ScamOwlExtension.entitlements; sourceTree = "<group>"; }};\n')
    s = add(s, "PBXGroup",
            f'\t\t{SHARED_GRP} /* ScamOwlShared */ = {{\n\t\t\tisa = PBXGroup;\n\t\t\tchildren = (\n'
            f'\t\t\t\t{RULES_REF} /* scamowl-rules.js */,\n\t\t\t\t{ENT_REF} /* ScamOwlExtension.entitlements */,\n'
            f'\t\t\t);\n\t\t\tname = ScamOwlShared;\n\t\t\tpath = ../ScamOwlShared;\n\t\t\tsourceTree = "<group>";\n\t\t}};\n')
    s = insert_list(s, f"{MAIN_GROUP} = {{", f"\t{SHARED_GRP} /* ScamOwlShared */,\n")
    embed_files = ""
    for e in EXTS:
        n = e["name"]
        T, PROD, SRC, INFO, GRP = (uid(n, k) for k in ("target", "product", "srcref", "inforef", "group"))
        BSRC, BCHK, BRUL, BEMB = (uid(n, k) for k in ("bsrc", "bchk", "brul", "bemb"))
        PSRC, PFW, PRES = (uid(n, k) for k in ("psrc", "pfw", "pres"))
        CL, CD, CR, PROXY, DEP = (uid(n, k) for k in ("cl", "cd", "cr", "proxy", "dep"))
        s = add(s, "PBXFileReference",
                f'\t\t{PROD} /* {n}.appex */ = {{isa = PBXFileReference; explicitFileType = "wrapper.app-extension"; includeInIndex = 0; path = {n}.appex; sourceTree = BUILT_PRODUCTS_DIR; }};\n'
                f'\t\t{SRC} /* {e["src"]} */ = {{isa = PBXFileReference; lastKnownFileType = sourcecode.swift; path = {e["src"]}; sourceTree = "<group>"; }};\n'
                f'\t\t{INFO} /* Info.plist */ = {{isa = PBXFileReference; lastKnownFileType = text.plist.xml; path = Info.plist; sourceTree = "<group>"; }};\n')
        bf = (f'\t\t{BSRC} /* {e["src"]} in Sources */ = {{isa = PBXBuildFile; fileRef = {SRC} /* {e["src"]} */; }};\n'
              f'\t\t{BCHK} /* ScamOwlCheck.swift in Sources */ = {{isa = PBXBuildFile; fileRef = {CHECK_REF} /* ScamOwlCheck.swift */; }};\n'
              f'\t\t{BEMB} /* {n}.appex in Embed Foundation Extensions */ = {{isa = PBXBuildFile; fileRef = {PROD} /* {n}.appex */; settings = {{ATTRIBUTES = (RemoveHeadersOnCopy, ); }}; }};\n')
        if e["rules"]:
            bf += f'\t\t{BRUL} /* scamowl-rules.js in Resources */ = {{isa = PBXBuildFile; fileRef = {RULES_REF} /* scamowl-rules.js */; }};\n'
        s = add(s, "PBXBuildFile", bf)
        embed_files += f"\t\t\t\t{BEMB} /* {n}.appex in Embed Foundation Extensions */,\n"
        s = add(s, "PBXGroup",
                f'\t\t{GRP} /* {n} */ = {{\n\t\t\tisa = PBXGroup;\n\t\t\tchildren = (\n'
                f'\t\t\t\t{SRC} /* {e["src"]} */,\n\t\t\t\t{INFO} /* Info.plist */,\n'
                f'\t\t\t);\n\t\t\tname = {n};\n\t\t\tpath = ../{n};\n\t\t\tsourceTree = "<group>";\n\t\t}};\n')
        s = insert_list(s, f"{MAIN_GROUP} = {{", f"\t{GRP} /* {n} */,\n")
        s = insert_list(s, f"{PRODUCTS} /* Products */ = {{", f"\t{PROD} /* {n}.appex */,\n")
        phase = lambda pid, isa, name, files: (
            f'\t\t{pid} /* {name} */ = {{\n\t\t\tisa = {isa};\n\t\t\tbuildActionMask = 2147483647;\n\t\t\tfiles = (\n'
            f'{files}\t\t\t);\n\t\t\trunOnlyForDeploymentPostprocessing = 0;\n\t\t}};\n')
        s = add(s, "PBXSourcesBuildPhase", phase(PSRC, "PBXSourcesBuildPhase", "Sources",
                 f"\t\t\t\t{BSRC} /* {e['src']} in Sources */,\n\t\t\t\t{BCHK} /* ScamOwlCheck.swift in Sources */,\n"))
        s = add(s, "PBXFrameworksBuildPhase", phase(PFW, "PBXFrameworksBuildPhase", "Frameworks", ""))
        s = add(s, "PBXResourcesBuildPhase", phase(PRES, "PBXResourcesBuildPhase", "Resources",
                 f"\t\t\t\t{BRUL} /* scamowl-rules.js in Resources */,\n" if e["rules"] else ""))
        s = add(s, "PBXNativeTarget",
                f'\t\t{T} /* {n} */ = {{\n\t\t\tisa = PBXNativeTarget;\n'
                f'\t\t\tbuildConfigurationList = {CL} /* Build configuration list for PBXNativeTarget "{n}" */;\n'
                f'\t\t\tbuildPhases = (\n\t\t\t\t{PSRC} /* Sources */,\n\t\t\t\t{PFW} /* Frameworks */,\n\t\t\t\t{PRES} /* Resources */,\n\t\t\t);\n'
                f'\t\t\tbuildRules = (\n\t\t\t);\n\t\t\tdependencies = (\n\t\t\t);\n\t\t\tname = {n};\n\t\t\tproductName = {n};\n'
                f'\t\t\tproductReference = {PROD} /* {n}.appex */;\n\t\t\tproductType = "com.apple.product-type.app-extension";\n\t\t}};\n')
        k = s.index("targets = (", s.index(f"{PROJECT} /* Project object */"))
        j = s.index(");", k)
        s = s[:j] + f"\t{T} /* {n} */,\n\t\t\t" + s[j:]
        cfg = lambda cid, name: (
            f'\t\t{cid} /* {name} */ = {{\n\t\t\tisa = XCBuildConfiguration;\n\t\t\tbuildSettings = {{\n'
            f'\t\t\t\tCODE_SIGN_ENTITLEMENTS = ../ScamOwlShared/ScamOwlExtension.entitlements;\n'
            f'\t\t\t\tCODE_SIGN_STYLE = Automatic;\n\t\t\t\tCURRENT_PROJECT_VERSION = 1;\n'
            f'\t\t\t\tGENERATE_INFOPLIST_FILE = NO;\n\t\t\t\tINFOPLIST_FILE = ../{n}/Info.plist;\n'
            f'\t\t\t\tIPHONEOS_DEPLOYMENT_TARGET = 15.0;\n'
            f'\t\t\t\tLD_RUNPATH_SEARCH_PATHS = "$(inherited) @executable_path/Frameworks @executable_path/../../Frameworks";\n'
            f'\t\t\t\tMARKETING_VERSION = 1.0;\n\t\t\t\tPRODUCT_BUNDLE_IDENTIFIER = {e["bid"]};\n'
            f'\t\t\t\tPRODUCT_NAME = "$(TARGET_NAME)";\n\t\t\t\tSDKROOT = iphoneos;\n\t\t\t\tSKIP_INSTALL = YES;\n'
            f'\t\t\t\tSWIFT_VERSION = 5.0;\n\t\t\t\tTARGETED_DEVICE_FAMILY = "1,2";\n'
            + ('\t\t\t\tVALIDATE_PRODUCT = YES;\n' if name == "Release" else '') +
            f'\t\t\t}};\n\t\t\tname = {name};\n\t\t}};\n')
        s = add(s, "XCBuildConfiguration", cfg(CD, "Debug") + cfg(CR, "Release"))
        s = add(s, "XCConfigurationList",
                f'\t\t{CL} /* Build configuration list for PBXNativeTarget "{n}" */ = {{\n\t\t\tisa = XCConfigurationList;\n'
                f'\t\t\tbuildConfigurations = (\n\t\t\t\t{CD} /* Debug */,\n\t\t\t\t{CR} /* Release */,\n\t\t\t);\n'
                f'\t\t\tdefaultConfigurationIsVisible = 0;\n\t\t\tdefaultConfigurationName = Release;\n\t\t}};\n')
        s = add(s, "PBXContainerItemProxy",
                f'\t\t{PROXY} /* PBXContainerItemProxy */ = {{\n\t\t\tisa = PBXContainerItemProxy;\n'
                f'\t\t\tcontainerPortal = {PROJECT} /* Project object */;\n\t\t\tproxyType = 1;\n'
                f'\t\t\tremoteGlobalIDString = {T};\n\t\t\tremoteInfo = {n};\n\t\t}};\n')
        s = add(s, "PBXTargetDependency",
                f'\t\t{DEP} /* PBXTargetDependency */ = {{\n\t\t\tisa = PBXTargetDependency;\n'
                f'\t\t\ttarget = {T} /* {n} */;\n\t\t\ttargetProxy = {PROXY} /* PBXContainerItemProxy */;\n\t\t}};\n')
        a = s.index(f"{APP_TARGET} /* App */ = {{")
        k = s.index("dependencies = (", a); j = s.index(");", k)
        s = s[:j] + f"\t{DEP} /* PBXTargetDependency */,\n\t\t\t" + s[j:]
    s = add(s, "PBXCopyFilesBuildPhase",
            f'\t\t{EMBED} /* Embed Foundation Extensions */ = {{\n\t\t\tisa = PBXCopyFilesBuildPhase;\n'
            f'\t\t\tbuildActionMask = 2147483647;\n\t\t\tdstPath = "";\n\t\t\tdstSubfolderSpec = 13;\n'
            f'\t\t\tfiles = (\n{embed_files}\t\t\t);\n\t\t\tname = "Embed Foundation Extensions";\n'
            f'\t\t\trunOnlyForDeploymentPostprocessing = 0;\n\t\t}};\n')
    a = s.index(f"{APP_TARGET} /* App */ = {{")
    k = s.index("buildPhases = (", a); j = s.index(");", k)
    s = s[:j] + f"\t{EMBED} /* Embed Foundation Extensions */,\n\t\t\t" + s[j:]
    open(PBX, "w").write(s)
    print("Added ScamOwlTexts, ScamOwlCalls and ScamOwlShare.")

main()
