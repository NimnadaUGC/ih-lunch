# 🔧 Fix: "Could not load default credentials" Error

## The Problem
Firebase Admin SDK needs authentication to access your production database.

---

## ✅ SOLUTION 1: Use Firebase Console (EASIEST - RECOMMENDED)

**Just create the data manually in Firebase Console:**

### Step 1: Go to Firestore Console
https://console.firebase.google.com/project/ideahub-lunch/firestore

### Step 2: Create Settings Collection

1. Click **"Start collection"**
2. Collection ID: `settings`
3. Click **"Next"**

4. Document ID: `global`
5. Add fields (click "+ Add field" for each):

```
Field: pollOpenTime
Type: string
Value: 08:30

Field: pollCloseTime
Type: string
Value: 11:30

Field: pollDaysOfWeek
Type: array
Values: 1, 2, 3, 4, 5

Field: adequacyPeoplePerPacket
Type: number
Value: 1.45

Field: defaultShopId
Type: string
Value: mainShop
```

6. Click **"Save"**

---

### Step 3: Create Shops Collection

1. Click **"Start collection"** (or "+ Start collection")
2. Collection ID: `shops`
3. Click **"Next"**

4. Document ID: `mainShop`
5. Add fields:

```
Field: name
Type: string
Value: Default Caterer

Field: isActive
Type: boolean
Value: true

Field: defaultCategory
Type: string
Value: Veg

Field: menu
Type: map
  Add fields inside:
    Veg (map):
      price: 400 (number)
      enabled: true (boolean)
    Non-Veg (map):
      price: 500 (number)
      enabled: true (boolean)

Field: sharedDiscountPerPerson
Type: map
  Add fields inside:
    Veg: 50 (number)
    Non-Veg: 50 (number)
```

6. Click **"Save"**

---

### Step 4: Create Fund Pool Collection

1. Click **"Start collection"**
2. Collection ID: `ops`
3. Click **"Next"**

4. Document ID: `pool`
5. Add field:

```
Field: currentBalance
Type: number
Value: 0
```

6. Click **"Save"**

---

### ✅ DONE! Your database is ready!

---

## 🔑 SOLUTION 2: Get Service Account Key (Advanced)

If you really want to use the script, follow these steps:

### Step 1: Download Service Account Key

1. Go to: https://console.firebase.google.com/project/ideahub-lunch/settings/serviceaccounts/adminsdk

2. Click **"Generate new private key"**

3. Click **"Generate key"**

4. A JSON file will download (e.g., `ideahub-lunch-xxxxxx.json`)

5. **Move it to a safe location:**
   ```bash
   mv ~/Downloads/ideahub-lunch-*.json ~/.firebase/ideahub-lunch-key.json
   ```

---

### Step 2: Set Environment Variable

```bash
export GOOGLE_APPLICATION_CREDENTIALS="$HOME/.firebase/ideahub-lunch-key.json"
```

---

### Step 3: Run Script Again

```bash
cd /Users/nimnada_nk/Internship/IdeaHub/Website/IH-FOODY
node scripts/seed-production.js
```

**Type:** `YES`

✅ It should work now!

---

## 🎯 RECOMMENDED: Use Firebase Console

**Why?**
- ✅ No authentication issues
- ✅ Visual interface
- ✅ See exactly what you're creating
- ✅ No risk of mistakes
- ✅ Takes only 5 minutes

**The script is just a convenience tool.** Creating data manually in Firebase Console is perfectly fine and actually safer for production!

---

## 🚀 After Creating Data

Continue with the deployment:

```bash
# Build website
cd apps/web
npm run build

# Create ZIP
cd dist
zip -r ih-foody-website.zip *
```

Then upload to cPanel as described in the deployment guide!

---

## ❓ Which Data is Essential?

You MUST create:
- ✅ `settings/global` - Poll times and configuration
- ✅ `shops/mainShop` - Menu prices
- ✅ `ops/pool` - Fund balance tracker

These 3 documents are all you need to start!

---

## 💡 Pro Tip

After your first deployment, you can manage all data through the Admin panel in your app:
- Add more shops
- Change prices
- Adjust settings
- Manage users

So manual creation is a ONE-TIME thing! 🎉
