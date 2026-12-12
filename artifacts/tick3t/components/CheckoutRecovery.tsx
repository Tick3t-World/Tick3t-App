import { TICK3T_API_URL } from '@/constants/api';
import React,{useState,useRef} from 'react';
import {View,Text,Pressable} from 'react-native';
import {customFetch} from '@workspace/api-client-react';
import {useTheme} from '@/context/ThemeContext';
import {existingCheckoutKey,clearCheckoutKey} from './retailCheckoutKey';
type Status={paymentId:string;status:string;fulfillmentStatus:string};
export default function CheckoutRecovery({userId,scope,onRecovered,onReset}:{userId:string;scope:string;onRecovered:(id:string)=>void;onReset:()=>void}){
 const [busy,B]=useState(false),[notice,N]=useState('');const lock=useRef(false);
 const {colors:C}=useTheme();
 async function recover(reset=false){if(lock.current)return;lock.current=true;B(true);N('');try{const key=await existingCheckoutKey(userId,scope);if(!key){N('No saved checkout.');return;}const result=await customFetch<Status>(TICK3T_API_URL + '/gifts/retail-checkout/recover',{method:'POST',responseType:'json',body:JSON.stringify({key})});onRecovered(result.paymentId);if(reset){if(result.status==='failed'&&result.fulfillmentStatus==='not_issued'){const release=await customFetch<{releaseAllowed:boolean;paymentId:string}>(TICK3T_API_URL + '/gifts/retail-checkout/release-failed',{method:'POST',responseType:'json',body:JSON.stringify({key})});if(!release.releaseAllowed||release.paymentId!==result.paymentId)throw Error('Release not confirmed');}else if(result.status!=='completed'||result.fulfillmentStatus!=='issued'){N('Previous order is unresolved. Key retained.');return;}await clearCheckoutKey(userId,scope);onReset();N('Previous order resolved. New purchase enabled.');}else N('Previous order recovered.');}catch{N('Recovery not confirmed. Saved key retained.');}finally{lock.current=false;B(false);}}
 return <View>{['Recover previous order','Start new purchase after resolution'].map((label,i)=><Pressable key={label} disabled={busy} accessibilityRole="button" onPress={()=>void recover(i===1)}><Text style={{color:C.primary,padding:8}}>{label}</Text></Pressable>)}{!!notice&&<Text accessibilityLiveRegion="polite" style={{color:C.text}}>{notice}</Text>}</View>;
}
