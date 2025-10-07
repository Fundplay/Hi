// ===================================================================
    //  CRUCIAL: PASTE YOUR FIREBASE CONFIGURATION OBJECT HERE
    //  This is the #1 reason for login pages not working.
    // ===================================================================
    const firebaseConfig = {
        apiKey: "AIzaSyAj_tnCf9n7QYL0I1_p7v6YRh7A1eiN7fE",
  authDomain: "test-66dca.firebaseapp.com",
  projectId: "test-66dca",
  storageBucket: "test-66dca.firebasestorage.app",
  messagingSenderId: "650941300097",
  appId: "1:650941300097:web:b4e9a63fd4fd64a7be3c80",
  measurementId: "G-5SP77R0VXL"
    };
    // ===================================================================


    // --- Initialize Firebase and Services ---
    if (!firebase.apps.length) {
        firebase.initializeApp(firebaseConfig);
    }
    const auth = firebase.auth();
    const db = firebase.firestore();

    // --- Global State ---
    let currentUser = null; // To store user data like name, balance, etc.

    // --- DOM Element References ---
    const loader = document.getElementById('loader');

    // --- Main Authentication Handler (The "Router") ---
    auth.onAuthStateChanged(user => {
        const path = window.location.pathname;

        if (user) {
            // User IS signed in.
            // If they are on a login/signup page, redirect them to the main app.
            if (path.includes('login.html') || path.includes('signup.html')) {
                window.location.replace('index.html');
                return;
            }
            // User is in the main app, so fetch their data and initialize the UI.
            db.collection('users').doc(user.uid).get()
                .then(doc => {
                    if (doc.exists) {
                        currentUser = { uid: user.uid, ...doc.data() };
                        initializeAppUI(); // This function will only run on index.html
                    } else {
                        // This case handles if a user exists in auth but not in the database.
                        console.error("Error: No user document found in Firestore!");
                        auth.signOut(); // Log them out to be safe.
                    }
                })
                .catch(error => console.error("Error fetching user data:", error));
        } else {
            // User IS NOT signed in.
            // If they are not on a login/signup page, redirect them to the login page.
            if (!path.includes('login.html') && !path.includes('signup.html')) {
                window.location.replace('login.html');
            } else {
                // We are on the login/signup page, so just hide the loader.
                if (loader) loader.style.display = 'none';
            }
        }
    });

    // --- Authentication Page Logic (LOGIN & SIGNUP) ---
    const loginForm = document.getElementById('login-form');
    if (loginForm) {
        loginForm.addEventListener('submit', (e) => {
            e.preventDefault();
            const email = document.getElementById('login-email').value;
            const password = document.getElementById('login-password').value;
            const submitButton = loginForm.querySelector('button[type="submit"]');

            // --- FIX: Provide immediate user feedback ---
            submitButton.disabled = true;
            submitButton.textContent = 'Logging In...';

            auth.signInWithEmailAndPassword(email, password)
                .catch(error => {
                    alert(error.message);
                    // --- FIX: Reset button state on error ---
                    submitButton.disabled = false;
                    submitButton.textContent = 'Login';
                });
            // onAuthStateChanged will handle the redirect upon success.
        });
    }

    const signupForm = document.getElementById('signup-form');
    if (signupForm) {
        signupForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const name = document.getElementById('signup-name').value;
            const email = document.getElementById('signup-email').value;
            const password = document.getElementById('signup-password').value;
            const submitButton = signupForm.querySelector('button[type="submit"]');

             // --- FIX: Provide immediate user feedback ---
            submitButton.disabled = true;
            submitButton.textContent = 'Creating Account...';

            try {
                const userCredential = await auth.createUserWithEmailAndPassword(email, password);
                const user = userCredential.user;
                // Create a user document in Firestore to store extra info
                await db.collection('users').doc(user.uid).set({
                    name: name,
                    email: email,
                    balance: 10000, // Starting bonus balance for new users
                    referralCode: (name.substring(0, 4) + Math.random().toString(36).substring(2, 6)).toUpperCase(),
                    createdAt: firebase.firestore.FieldValue.serverTimestamp()
                });
                // onAuthStateChanged will handle the redirect upon success.
            } catch (error) {
                alert(error.message);
                 // --- FIX: Reset button state on error ---
                submitButton.disabled = false;
                submitButton.textContent = 'Create Account';
            }
        });
    }


    // ===============================================
    // --- MAIN APP LOGIC (runs only on index.html) ---
    // ===============================================
    function initializeAppUI() {
        const appContainer = document.getElementById('app-container');
        if (!appContainer) return; // Guard clause: Don't run this on login pages

        // Show the app now that data is loaded
        if (loader) loader.style.display = 'none';
        appContainer.style.display = 'block';

        loadUserProfile();
        loadUserInvestments();
        setupMainAppEventListeners();
    }
    
    function loadUserProfile() {
        const balanceAmountEl = document.querySelector('.balance-amount');
        const profileNameEl = document.getElementById('profile-name');
        const profileEmailEl = document.getElementById('profile-email');
        const referralCodeEl = document.getElementById('referral-code');

        if (!currentUser) return;
        
        balanceAmountEl.textContent = formatCurrency(currentUser.balance);
        profileNameEl.textContent = currentUser.name;
        profileEmailEl.textContent = currentUser.email;
        referralCodeEl.textContent = currentUser.referralCode;
    }

    async function loadUserInvestments() {
        const investedPlansContainer = document.querySelector('.invested-plans-container');
        investedPlansContainer.innerHTML = '<h2>Your Active Investments</h2>'; // Clear previous
        
        const snapshot = await db.collection('investments').where('userId', '==', currentUser.uid).get();
        if (snapshot.empty) {
            investedPlansContainer.innerHTML += '<p class="no-investments">You have no active investments yet.</p>';
        } else {
            snapshot.forEach(doc => {
                const investment = doc.data();
                addInvestmentToDashboard(investment.planName, formatCurrency(investment.amount));
            });
        }
    }

    async function handleInvestment(planName, planPrice) {
        if (currentUser.balance < planPrice) return alert("Insufficient balance.");
        
        const newBalance = currentUser.balance - planPrice;
        const userRef = db.collection('users').doc(currentUser.uid);
        const investmentRef = db.collection('investments').doc();
        
        const batch = db.batch();
        batch.update(userRef, { balance: newBalance });
        batch.set(investmentRef, {
            userId: currentUser.uid, planName: planName, amount: planPrice, status: 'active',
            investedAt: firebase.firestore.FieldValue.serverTimestamp()
        });
        
        try {
            await batch.commit();
            currentUser.balance = newBalance;
            document.querySelector('.balance-amount').textContent = formatCurrency(newBalance);
            addInvestmentToDashboard(planName, formatCurrency(planPrice));
            showCongratsModal(planName);
        } catch (error) {
            alert("An error occurred during investment. Please try again.");
            console.error("Investment failed:", error);
        }
    }
    
    function setupMainAppEventListeners() {
        // --- Page Navigation ---
        const allLinks = document.querySelectorAll('.nav-link, .internal-link');
        const pages = document.querySelectorAll('.page');
        allLinks.forEach(link => {
            link.addEventListener('click', e => {
                e.preventDefault();
                const targetPageId = link.dataset.page;
                if (!targetPageId) return;
                pages.forEach(p => p.classList.remove('active'));
                document.getElementById(targetPageId).classList.add('active');
                if (link.classList.contains('nav-link')) {
                    document.querySelectorAll('.nav-link').forEach(l => l.classList.remove('active'));
                    link.classList.add('active');
                }
            });
        });
        
        // --- Invest Buttons ---
        document.querySelectorAll('.invest-btn').forEach(button => {
            button.addEventListener('click', () => {
                const planName = button.dataset.name;
                const planPrice = parseFloat(button.dataset.price.replace(/[$,]/g, ''));
                handleInvestment(planName, planPrice);
            });
        });
        
        // --- Logout Button ---
        const logoutBtn = document.getElementById('logout-btn');
        if(logoutBtn) logoutBtn.addEventListener('click', e => { e.preventDefault(); auth.signOut(); });
        
        // --- Complaint Form ---
        const complaintForm = document.getElementById('complaint-form');
        if(complaintForm){
            complaintForm.addEventListener('submit', async e => {
                e.preventDefault();
                const subject = document.getElementById('complaint-subject').value;
                const message = document.getElementById('complaint-message').value;
                try {
                    await db.collection('complaints').add({
                        userId: currentUser.uid, userName: currentUser.name, subject, message,
                        submittedAt: firebase.firestore.FieldValue.serverTimestamp()
                    });
                    alert('Complaint submitted successfully.');
                    complaintForm.reset();
                    document.getElementById('complaint-page').classList.remove('active');
                    document.getElementById('profile-page').classList.add('active');
                } catch (error) { alert('Error submitting complaint.'); console.error(error); }
            });
        }

        // --- Modal ---
        const modal = document.getElementById('congrats-modal');
        if (modal) {
             const closeBtn = modal.querySelector('.close-btn');
             if (closeBtn) closeBtn.addEventListener('click', () => modal.style.display = 'none');
             window.addEventListener('click', e => { if (e.target === modal) modal.style.display = 'none'; });
        }
    }

    // --- Helper Functions ---
    const formatCurrency = (num) => typeof num === 'number' ? num.toLocaleString('en-US', { style: 'currency', currency: 'USD' }) : '$0.00';
    
    function addInvestmentToDashboard(name, priceString) {
        const container = document.querySelector('.invested-plans-container');
        const noInvestmentsEl = container.querySelector('.no-investments');
        if (noInvestmentsEl) noInvestmentsEl.style.display = 'none';
        
        const card = document.createElement('div');
        card.classList.add('invested-plan-card', 'card-style');
        card.innerHTML = `<div class="invested-plan-details"><h4>${name}</h4><strong>${priceString}</strong></div><span class="status-active">Active</span>`;
        container.appendChild(card);
    }
    
    function showCongratsModal(planName) {
        const modal = document.getElementById('congrats-modal');
        document.getElementById('invested-plan-name').textContent = planName;
        modal.style.display = 'flex';
    }
});