import { TICK3T_API_URL } from '@/constants/api';
import React,{useState,useEffect} from 'react';
import {View,Text,Pressable} from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import {customFetch} from '@workspace/api-client-react';
import {useTheme} from '@/context/ThemeContext';
const request=(giftId:string)=>customFetch<{token:string}>(TICK3T_API_URL + '/gifts/retail/presentation',{method:'POST',responseType:'json',body:JSON.stringify({giftId})});
export default function RetailPresentation({giftId}:{giftId:string}){
 const {colors:C}=useTheme();
 const [token,setToken]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{if(!token)return;const timer=setTimeout(()=>setToken(''),55000);return()=>clearTimeout(timer);},[token]);
 async function generate(){if(busy)return;setBusy(true);setToken('');setError('');const started=Date.now();try{const r=await request(giftId);if(Date.now()-started>5000||typeof r.token!=='string')throw Error();setToken(r.token);}catch{setError('Could not generate a fresh code. Try again online.');}finally{setBusy(false);}}
 return <View style={{gap:8}}><Pressable accessibilityRole="button" disabled={busy} onPress={()=>void generate()}><Text style={{color:C.primary,fontWeight:'700'}}>Generate retail QR</Text></Pressable>{!!token&&<><View style={{backgroundColor:'white',padding:16,alignSelf:'center'}}><QRCode value={token} size={220}/></View><Pressable accessibilityRole="button" onPress={()=>setToken('')}><Text style={{color:C.primary}}>Hide code</Text></Pressable></>}{!!error&&<Text style={{color:C.textSecondary}}>{error}</Text>}<Text style={{color:C.textSecondary}}>Online verification only. Code expires within one minute. No payment is authorized.</Text></View>;
}