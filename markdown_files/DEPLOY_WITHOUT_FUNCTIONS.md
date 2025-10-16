# Deploy Without Cloud Functions (Free Spark Plan)

If you want to stay on the **Free Spark Plan** and avoid adding a billing account, you can deploy without Cloud Functions.

## What Changes

### Lost Features (Will Need Manual Work):
1. ❌ **Auto-open polls at 8:30 AM** → Admin opens manually each morning
2. ❌ **Auto-close polls at 11:30 AM** → Admin closes manually at delivery time
3. ❌ **Auto-charge members** → Manager marks "shop paid" and charges members manually

### Still Works Normally:
✅ Authentication (Google Sign-in)
✅ Firestore database (polls, votes, payments, shops)
✅ Real-time updates
✅ Payment tracking
✅ Manager controls
✅ All UI features

## Deployment Steps

### 1. Skip Cloud Functions Deployment

Instead of deploying functions, only deploy Firestore rules:

```bash
cd /Users/nimnada_nk/Internship/IdeaHub/Website/IH-FOODY

# Only deploy Firestore security rules
firebase deploy --only firestore:rules
```

### 2. Build Website

```bash
cd apps/web
npm install
npm run build
```

### 3. Deploy to cPanel

Follow the same cPanel deployment steps from `PRODUCTION_DEPLOYMENT_GUIDE.md`:

1. ZIP the build:
   ```bash
   cd dist
   zip -r ih-foody-website.zip *
   ```

2. Upload to cPanel file manager at `ihfoods.ideahub.csbodima.lk/`

3. Extract files

4. Create `.htaccess` file (same as in guide)

### 4. Manual Workflow for Admins/Managers

#### Every Morning (8:30 AM):
1. Admin logs into ihfoods.ideahub.csbodima.lk
2. Clicks "Admin" tab
3. Clicks "Open Today's Poll" button

#### At Delivery Time (~11:30 AM):
1. Admin clicks "Close Poll" button
2. Manager clicks "Set Delivered" when food arrives

#### After Shop Payment:
1. Manager marks "Shop Paid"
2. Manager clicks "Charge Members" to deduct from balances

## Switching to Blaze Later

You can **upgrade to Blaze plan anytime** to enable automation:

1. Visit: https://console.firebase.google.com/project/ideahub-lunch/usage/details
2. Upgrade to Blaze (still free within limits)
3. Deploy functions: `firebase deploy --only functions`
4. Automation starts working immediately!

## Cost Estimate if You Upgrade

With Blaze plan enabled:
- Expected monthly cost: **$0.00** (within free tier)
- Your usage: ~100 function calls/day = 3,000/month
- Free tier: 2,000,000 calls/month
- You're using **0.15%** of free tier!

## Recommendation

**Upgrade to Blaze** - It's designed for production apps and you'll never pay anything with your usage levels. The "pay-as-you-go" name is misleading - it's really "free with the option to scale if needed."

But if you prefer manual control, the app works perfectly fine without functions! 👍
