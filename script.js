
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";

import {
    getAuth,
    createUserWithEmailAndPassword,
    signInWithEmailAndPassword,
    updateProfile,
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";

import {
    getFirestore,
    doc,
    setDoc
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

/* FIREBASE CONFIGURATION */

const firebaseConfig = {
    apiKey: "AIzaSyD08D27VyDZlPb67L2ZOQOvSWnxQ8dbogM",
    authDomain: "skillloop-2721a.firebaseapp.com",
    projectId: "skillloop-2721a",
    storageBucket: "skillloop-2721a.firebasestorage.app",
    messagingSenderId: "312663875718",
    appId: "1:312663875718:web:1661f2862db141fdee3107",
    measurementId: "G-X8PT38J1RB"
};

/* INITIALIZE FIREBASE */

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

/* PAGE ELEMENTS */

const authModal = document.getElementById("authModal");
const registerSection = document.getElementById("registerSection");
const loginSection = document.getElementById("loginSection");

const registerForm = document.getElementById("registerForm");
const loginForm = document.getElementById("loginForm");

const registerMessage = document.getElementById("registerMessage");
const loginMessage = document.getElementById("loginMessage");

/* OPEN AND CLOSE MODAL */

function openRegister() {
    authModal.style.display = "flex";
    registerSection.hidden = false;
    loginSection.hidden = true;
    registerMessage.textContent = "";
    registerForm.reset();
}

function openLogin() {
    authModal.style.display = "flex";
    registerSection.hidden = true;
    loginSection.hidden = false;
    loginMessage.textContent = "";
    loginForm.reset();
}

document.getElementById("signupBtn").addEventListener("click", openRegister);
document.getElementById("heroSignup").addEventListener("click", openRegister);
document.getElementById("bottomSignup").addEventListener("click", openRegister);

document.getElementById("loginBtn").addEventListener("click", openLogin);

document.getElementById("closeAuth").addEventListener("click", () => {
    authModal.style.display = "none";
});

document.getElementById("showLogin").addEventListener("click", (event) => {
    event.preventDefault();
    openLogin();
});

document.getElementById("showRegister").addEventListener("click", (event) => {
    event.preventDefault();
    openRegister();
});

authModal.addEventListener("click", (event) => {
    if (event.target === authModal) {
        authModal.style.display = "none";
    }
});

/* STUDENT REGISTRATION */

registerForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    const name = document.getElementById("fullName").value.trim();
    const email = document.getElementById("registerEmail").value.trim();
    const college = document.getElementById("college").value.trim();
    const password = document.getElementById("registerPassword").value;

    registerMessage.style.color = "#087e83";
    registerMessage.textContent = "Creating your account...";

    try {
        const userCredential = await createUserWithEmailAndPassword(
            auth,
            email,
            password
        );

        const user = userCredential.user;

        await updateProfile(user, {
            displayName: name
        });

        await setDoc(doc(db, "students", user.uid), {
            fullName: name,
            email: email,
            college: college,
            credits: 0,
            level: "Starter",
            skillsToTeach: [],
            skillsToLearn: [],
            availability: "",
            bio: "",
            createdAt: new Date()
        });

        registerMessage.style.color = "green";
        registerMessage.textContent = "Account created successfully! Redirecting...";

        setTimeout(() => {
            window.location.href = "dashboard.html";
        }, 1000);

    } catch (error) {
        registerMessage.style.color = "red";

        if (error.code === "auth/email-already-in-use") {
            registerMessage.textContent = "This email is already registered. Please log in.";
        } else if (error.code === "auth/weak-password") {
            registerMessage.textContent = "Please use a stronger password.";
        } else if (error.code === "auth/invalid-email") {
            registerMessage.textContent = "Please enter a valid email address.";
        } else {
            registerMessage.textContent = error.message;
        }
    }
});

/* STUDENT LOGIN */

loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    const email = document.getElementById("loginEmail").value.trim();
    const password = document.getElementById("loginPassword").value;

    loginMessage.style.color = "#087e83";
    loginMessage.textContent = "Logging in...";

    try {
        await signInWithEmailAndPassword(auth, email, password);

        loginMessage.style.color = "green";
        loginMessage.textContent = "Login successful! Redirecting...";

        setTimeout(() => {
            window.location.href = "dashboard.html";
        }, 700);

    } catch (error) {
        loginMessage.style.color = "red";

        if (
            error.code === "auth/invalid-credential" ||
            error.code === "auth/wrong-password" ||
            error.code === "auth/user-not-found"
        ) {
            loginMessage.textContent = "Incorrect email or password.";
        } else {
            loginMessage.textContent = error.message;
        }
    }
});

/* AUTHENTICATION CHECK */

onAuthStateChanged(auth, (user) => {
    if (user) {
        console.log("SKILLLOOP user is logged in:", user.email);
    } else {
        console.log("No student is currently logged in.");
    }
});

console.log("SKILLLOOP authentication system loaded!");
