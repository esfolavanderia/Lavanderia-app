// Conexão com o Firebase (projeto esfo-lavanderia).
// Estes dados NÃO são secretos: a proteção dos dados é feita pelas regras do Firestore (firestore.rules).
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

export const firebaseConfig = {
  apiKey: "AIzaSyDSKScLJuTiFicwPFSryme8Rri8gvVyVpo",
  authDomain: "esfo-lavanderia.firebaseapp.com",
  projectId: "esfo-lavanderia",
  storageBucket: "esfo-lavanderia.firebasestorage.app",
  messagingSenderId: "555790307116",
  appId: "1:555790307116:web:0755acd0996b58494fa689",
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
auth.languageCode = "pt-BR"; // e-mails de confirmação e de senha em português
export const db = getFirestore(app);
