# 🚀 Quick Deployment Checklist

**Target:** `ihfoods.ideahub.csbodima.lk`  
**Date:** October 14, 2025

---

## ✅ Pre-Deployment Checklist

### **1. Environment Setup**
- [ ] Node.js v20+ installed
- [ ] Firebase CLI installed: `npm install -g firebase-tools`
- [ ] Logged into Firebase: `firebase login`
- [ ] Project selected: `firebase use ideahub-lunch`

### **2. Firebase Services Enabled**
- [ ] Authentication (Google provider)
- [ ] Firestore Database (production mode)
- [ ] Cloud Functions
- [ ] Firebase Hosting
- [ ] Cloud Messaging (FCM)

### **3. Authorized Domains Added**
- [ ] `ideahub-lunch.web.app`
- [ ] `ideahub-lunch.firebaseapp.com`
- [ ] `ihfoods.ideahub.csbodima.lk`

---

## 🔥 Firebase Deployment Steps

### **Step 1: Deploy Rules & Functions**
```bash
# From project root
firebase deploy --only firestore:rules
firebase deploy --only functions
```

**Expected:**
```
✔  Deploy complete!
Function URL: https://us-central1-ideahub-lunch.cloudfunctions.net/...
```

---

### **Step 2: Initialize Database (ONE TIME ONLY)**

**Option A: Manual (Firebase Console)**
1. Go to: https://console.firebase.google.com/project/ideahub-lunch/firestore
2. Create documents as per guide (settings/global, shops/mainShop, ops/pool)

**Option B: Script**
```bash
node scripts/seed-production.js
```

---

### **Step 3: Build Web App**
```bash
cd apps/web
npm install
npm run build
cd ../..
```

**Verify:**
- [ ] Build completes without errors
- [ ] `apps/web/dist/` contains files

---

### **Step 4: Test Build Locally**
```bash
cd apps/web
npm run preview
```

**Test at:** http://localhost:4173
- [ ] App loads
- [ ] Sign in works
- [ ] No emulator warnings
- [ ] Firebase connects to production

---

### **Step 5: Deploy to Firebase Hosting**
```bash
firebase deploy --only hosting
```

**Test at:** https://ideahub-lunch.web.app
- [ ] App loads
- [ ] Sign in with `nimnada@ideahub.lk`
- [ ] Admin role assigned automatically
- [ ] Can create polls

---

## 🌐 Custom Domain Setup

### **Option A: Firebase Hosting (RECOMMENDED)**

#### **1. Add Domain in Firebase**
1. Go to: https://console.firebase.google.com/project/ideahub-lunch/hosting
2. Click "Add custom domain"
3. Enter: `ihfoods.ideahub.csbodima.lk`
4. Note the DNS records provided

#### **2. Configure DNS in cPanel**
**Zone Editor → Add Records:**

```
Type: A
Name: ihfoods
Value: 151.101.1.195
TTL: 14400

Type: A
Name: ihfoods
Value: 151.101.65.195
TTL: 14400

Type: TXT
Name: ihfoods
Value: firebase=ideahub-lunch-xxxxx
TTL: 14400
```

#### **3. Wait & Verify**
- [ ] DNS propagated (check: `nslookup ihfoods.ideahub.csbodima.lk`)
- [ ] Firebase verified domain
- [ ] SSL certificate issued (~15 mins)
- [ ] App accessible at: `https://ihfoods.ideahub.csbodima.lk`

---

### **Option B: cPanel Static Hosting**

#### **1. Build & Upload**
```bash
cd apps/web
npm run build
cd dist
zip -r ih-foody-build.zip *
```

Upload to cPanel: `public_html/ihfoods/`

#### **2. Create .htaccess**
See full guide for `.htaccess` content

#### **3. Setup SSL**
cPanel → SSL/TLS Status → Run AutoSSL

---

## ⚙️ Post-Deployment Setup

### **1. Scheduler Strategy (Use ONE automation source)**

Use the in-functions scheduler (`nextActionsTick`) as the primary automation path.

- ✅ Recommended: keep Firebase scheduled functions enabled (`nextActionsTick` / `schedulerTick` as compatibility fallback)
- ❌ Avoid creating extra Cloud Scheduler jobs for `openPollForToday`, `closePoll`, `markEnRouteIfOrdered`, `markDeliveredIfEnRoute` at the same time

If you need manual/ops triggering, use protected HTTP endpoints only on demand:

- `nextActionsTickHttp`
- `recomputeNextActionsHttp`

All manual calls must include: `x-cron-secret: YOUR_SECRET`

---

### **2. Test Complete Workflow**

**As Admin (nimnada@ideahub.lk):**
- [ ] Sign in
- [ ] Verify admin badge shows
- [ ] Open today's poll
- [ ] Submit a vote
- [ ] View activity stream
- [ ] Close poll
- [ ] Mark payments
- [ ] Finalize payments

**As Regular User:**
- [ ] Sign in with another `@ideahub.lk` account
- [ ] Submit vote
- [ ] View own response
- [ ] View ledger

---

## 📊 Monitoring Setup

### **1. Enable Analytics**
https://console.firebase.google.com/project/ideahub-lunch/analytics

### **2. Monitor Functions**
```bash
firebase functions:log
```

### **3. Setup Alerts (Optional)**
Cloud Console → Monitoring → Alerting

---

## 🎯 Final Verification

### **Functionality Checklist**
- [ ] Authentication works
- [ ] Poll creation works
- [ ] Voting works
- [ ] Payment tracking works
- [ ] Timeline displays correctly
- [ ] Ledger shows balance
- [ ] Manager features accessible
- [ ] Admin panel works

### **Performance Checklist**
- [ ] Page loads < 3 seconds
- [ ] No console errors
- [ ] PWA installable
- [ ] Offline mode works
- [ ] Mobile responsive

### **Security Checklist**
- [ ] HTTPS enabled
- [ ] Firestore rules deployed
- [ ] Only `@ideahub.lk` can sign in
- [ ] Admin/manager roles work
- [ ] Payment modifications restricted

---

## 🐛 Quick Troubleshooting

### **Issue: "Not authorized"**
**Fix:** Add domain to Firebase Auth settings

### **Issue: Functions not working**
**Check:** `firebase functions:log`

### **Issue: SSL not working**
**Wait:** 15-30 minutes for provisioning

### **Issue: DNS not resolving**
**Check:** `nslookup ihfoods.ideahub.csbodima.lk`

---

## 📞 Support Resources

- **Firebase Console:** https://console.firebase.google.com/project/ideahub-lunch
- **Cloud Console:** https://console.cloud.google.com/home/dashboard?project=ideahub-lunch
- **Documentation:** `/PRODUCTION_DEPLOYMENT_GUIDE.md`
- **Contact:** nimnada@ideahub.lk

---

## 🎉 Success!

Your app should now be live at:
- 🔗 **Firebase:** https://ideahub-lunch.web.app
- 🔗 **Custom:** https://ihfoods.ideahub.csbodima.lk

**Congratulations on your deployment!** 🚀

---

**Date Completed:** _______________  
**Deployed By:** _______________  
**Production URL:** https://ihfoods.ideahub.csbodima.lk
