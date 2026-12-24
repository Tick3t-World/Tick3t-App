import { TICK3T_API_URL } from '@/constants/api';
import React,{useState} from 'react';
import {View,Text,Pressable,Alert} from 'react-native';
import {useQuery} from '@tanstack/react-query';
import {customFetch} from '@workspace/api-client-react';
import {useAuth} from '@/context/AuthContext';
import {useTheme} from '@/context/ThemeContext';
type Request={id:string;amountMinor:number;currency:string;expiresAt:string;branch:{name:string;merchant:{displayName:string}}};
const base=TICK3T_API_URL + '/gifts/retail';
export default function RetailPaymentRequests(){
 const {user}=useAuth();
 return user&&!user.id.startsWith('user-')?<Requests key={user.id} userId={user.id}/>:null;
}
function Requests({userId}:{userId:string}){
 const {colors:C}=useTheme();
 const [busy,setBusy]=useState(false),[feedback,setFeedback]=useState('');
 const q=useQuery({queryKey:['retail-requests',userId],queryFn:()=>customFetch<{requests:Request[];approvalAvailable:boolean}>(base+'/pending',{responseType:'json'}),retry:false,gcTime:0,refetchInterval:10000});
 async function approve(id:string){if(busy||q.data?.approvalAvailable!==true)return;setBusy(true);setFeedback('');try{await customFetch(base+'/'+encodeURIComponent(id)+'/approve',{method:'POST',responseType:'json',body:JSON.stringify({})});setFeedback('Payment completed.');}catch{setFeedback('Payment not confirmed. Refresh requests and wallet before retrying.');}finally{await q.refetch();setBusy(false);}}
 async function decline(id:string){if(busy)return;setBusy(true);setFeedback('');try{await customFetch(base+'/'+encodeURIComponent(id)+'/decline',{method:'POST',responseType:'json',body:JSON.stringify({})});setFeedback('Payment request declined.');}catch{setFeedback('Unable to decline. Refresh requests.');}finally{await q.refetch();setBusy(false);}}
 const button=(title:string,action:()=>void,disabled=false)=><Pressable accessibilityRole="button" accessibilityState={{disabled}} disabled={disabled} onPress={action} style={{padding:12,borderWidth:1,borderColor:C.border,borderRadius:12,opacity:disabled?0.5:1}}><Text style={{color:C.text,fontWeight:'700'}}>{title}</Text></Pressable>;
 return <View style={{gap:12}}><Text style={{color:C.text,fontSize:20,fontWeight:'700'}}>Retail payment requests</Text>{button('Refresh requests',()=>void q.refetch(),q.isFetching)}{q.isPending?<Text style={{color:C.textSecondary}}>Loading requests…</Text>:q.isError?<Text style={{color:C.textSecondary}}>Unable to retrieve requests.</Text>:!q.data?.requests.length?<Text style={{color:C.textSecondary}}>No pending requests.</Text>:q.data.requests.map(r=><View key={r.id} style={{padding:16,borderWidth:1,borderColor:C.border,borderRadius:12,gap:8}}><Text style={{color:C.text,fontWeight:'700'}}>{r.branch.merchant.displayName}</Text><Text style={{color:C.textSecondary}}>{r.branch.name}</Text><Text style={{color:C.text,fontSize:24,fontWeight:'800'}}>{r.currency} {(r.amountMinor/100).toFixed(2)}</Text><Text style={{color:C.textSecondary}}>Expires {new Date(r.expiresAt).toLocaleTimeString()}</Text>{button(q.data?.approvalAvailable?'Approve payment':'Approval unavailable',()=>Alert.alert('Authorize payment?',r.currency+' '+(r.amountMinor/100).toFixed(2),[{text:'Cancel',style:'cancel'},{text:'Approve',onPress:()=>void approve(r.id)}]),busy||q.data?.approvalAvailable!==true)}{button('Decline',()=>Alert.alert('Decline payment?','No payment will be authorized.',[{text:'Cancel',style:'cancel'},{text:'Decline',style:'destructive',onPress:()=>void decline(r.id)}]),busy)}</View>)}{!!feedback&&<Text accessibilityLiveRegion="polite" style={{color:C.textSecondary}}>{feedback}</Text>}<Text style={{color:C.textSecondary}}>Payment approval is available only when enabled by the server.</Text></View>;
}
