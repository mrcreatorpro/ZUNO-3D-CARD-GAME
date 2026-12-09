import express from 'express';import cors from 'cors';import pg from 'pg';import {initializeApp,cert} from 'firebase-admin/app';import {getAuth} from 'firebase-admin/auth';
const {DATABASE_URL,FIREBASE_SERVICE_ACCOUNT,ALLOWED_ORIGIN,PORT=10000}=process.env;
if(!DATABASE_URL||!FIREBASE_SERVICE_ACCOUNT||!ALLOWED_ORIGIN)throw Error('Set DATABASE_URL, FIREBASE_SERVICE_ACCOUNT and ALLOWED_ORIGIN');
initializeApp({credential:cert(JSON.parse(FIREBASE_SERVICE_ACCOUNT))});
const db=new pg.Pool({connectionString:DATABASE_URL});
await db.query(`CREATE TABLE IF NOT EXISTS zuno_profiles(uid TEXT PRIMARY KEY, player_id UUID NOT NULL UNIQUE DEFAULT gen_random_uuid(), username VARCHAR(24) NOT NULL, created_at TIMESTAMPTZ DEFAULT now()); CREATE UNIQUE INDEX IF NOT EXISTS zuno_unique_username ON zuno_profiles (lower(username));`);
const app=express();app.disable('x-powered-by');
app.use(express.static('Website'));
app.use(cors({origin:ALLOWED_ORIGIN,methods:['GET','PUT'],allowedHeaders:['Authorization','Content-Type']}));app.use(express.json({limit:'4kb'}));app.use('/api',(_req,res,next)=>{res.set('Cache-Control','no-store');next();});
app.get('/health',(_req,res)=>res.json({ok:true}));
async function identity(req,res,next){try{const token=req.headers.authorization?.match(/^Bearer (\S+)$/)?.[1];if(!token)return res.status(401).json({error:'Sign in required.'});const decoded=await getAuth().verifyIdToken(token,true);if(decoded.firebase?.sign_in_provider!=='google.com')return res.status(403).json({error:'Google sign-in required.'});req.uid=decoded.uid;next();}catch{return res.status(401).json({error:'Session invalid. Sign in again.'});}}
app.get('/api/profile',identity,async(req,res)=>{const r=await db.query('SELECT player_id,username FROM zuno_profiles WHERE uid=$1',[req.uid]);if(!r.rows.length)return res.status(404).json({error:'Choose a username.'});res.json(r.rows[0]);});
app.put('/api/profile',identity,async(req,res)=>{const n=typeof req.body?.username==='string'?req.body.username.normalize('NFC').trim():'';if(!/^[\p{L}\p{M}\p{N}_ -]{3,24}$/u.test(n))return res.status(400).json({error:'Choose a valid 3–24 character username.'});try{await db.query('INSERT INTO zuno_profiles(uid,username) VALUES($1,$2) ON CONFLICT (uid) DO NOTHING',[req.uid,n]);const r=await db.query('SELECT player_id,username FROM zuno_profiles WHERE uid=$1',[req.uid]);res.json(r.rows[0]);}catch(e){if(e.code==='23505')return res.status(409).json({error:'That username is already taken.'});throw e;}});
app.use((err,req,res,next)=>{console.error('Request failed',err.code||err.name);res.status(500).json({error:'Profile service unavailable. Please retry.'});});
app.listen(Number(PORT),'0.0.0.0',()=>console.log('ZUNO profile API listening'));
