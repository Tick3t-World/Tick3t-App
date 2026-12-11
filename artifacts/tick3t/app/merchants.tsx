import React,{useState} from 'react';
import {View,Text,TextInput,Pressable,ScrollView,KeyboardAvoidingView,Platform} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {useRouter} from 'expo-router';
import {useQuery} from '@tanstack/react-query';
import {customFetch} from '@workspace/api-client-react';
import {useAuth} from '@/context/AuthContext';
import {useTheme} from '@/context/ThemeContext';

type Membership={role:string;merchant:{id:string;displayName:string;country:string;status:string}};
const api=<T,>(path:string,body?:object)=>customFetch<T>('https://api.tick3t.club/merchants'+path,{responseType:'json',method:body?'POST':'GET',...(body?{body:JSON.stringify(body)}:{})});
export default function Merchants(){
 const {user,isLoading}=useAuth();const {colors:C}=useTheme();const router=useRouter();
 const authenticated=!!user&&!user.id.startsWith('user-');
 const [legalName,setLegalName]=useState(''),[displayName,setDisplayName]=useState(''),[country,setCountry]=useState('ZW'),[busy,setBusy]=useState(false),[feedback,setFeedback]=useState<{owner:string;text:string}|null>(null);
 const memberships=useQuery({queryKey:['merchant-memberships',user?.id],queryFn:()=>api<{memberships:Membership[]}>('/me'),enabled:authenticated,retry:false,gcTime:0});
 const valid=legalName.trim().length>=2&&displayName.trim().length>=2&&/^[A-Z]{2}$/.test(country);
 const label={color:C.text,fontWeight:'700' as const};const muted={color:C.textSecondary};const panel={borderWidth:1,borderColor:C.border,borderRadius:20,padding:18,gap:12};const field={borderWidth:1,borderColor:C.border,borderRadius:12,padding:12,color:C.text,minHeight:48};
 const button=(title:string,onPress:()=>void,disabled=false)=><Pressable accessibilityRole="button" accessibilityState={{disabled}} disabled={disabled} onPress={onPress} style={{padding:14,borderRadius:12,borderWidth:1,borderColor:C.border,opacity:disabled?0.5:1}}><Text style={label}>{title}</Text></Pressable>;
 async function register(){if(!user||!authenticated||!valid||busy)return;setBusy(true);setFeedback(null);try{await api('/',{legalName:legalName.trim(),displayName:displayName.trim(),country});setFeedback({owner:user.id,text:'Registration submitted for verification.'});await memberships.refetch();}catch{setFeedback({owner:user.id,text:'Registration failed. Check your details and verified email.'});}finally{setBusy(false);}}
 return <SafeAreaView style={{flex:1,backgroundColor:C.background}}><KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==='ios'?'padding':undefined}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:20,gap:16,paddingBottom:40}}>
 {button('Back',()=>router.back())}<Text style={muted}>Tick3t for businesses</Text><Text style={{color:C.text,fontSize:32,fontWeight:'900'}}>Your merchant workspace</Text><Text style={muted}>Manage your business and prepare to offer branded gifts.</Text>
 {isLoading?<Text style={muted}>Checking session…</Text>:!authenticated?<Text style={muted}>Sign in with your central Tick3t account to manage a business.</Text>:<>
 {memberships.isPending?<Text style={muted}>Loading businesses…</Text>:memberships.isError?button('Retry businesses',()=>void memberships.refetch()):memberships.data?.memberships.map(({merchant,role})=><View key={merchant.id} style={panel}><Text style={label}>{merchant.displayName}</Text><Text style={muted}>{role} · {merchant.status}</Text><Text style={muted}>{merchant.status==='verified'?'Verified. Commercial activation is separate.':merchant.status==='pending'?'Awaiting verification.':'Business operations restricted.'}</Text></View>)}
 <View style={panel}><Text style={{...label,fontSize:21}}>Register a business</Text><Text style={label}>Legal business name</Text><TextInput accessibilityLabel="Legal business name" style={field} value={legalName} maxLength={200} onChangeText={setLegalName}/><Text style={label}>Trading name</Text><TextInput accessibilityLabel="Trading name" style={field} value={displayName} maxLength={100} onChangeText={setDisplayName}/><Text style={label}>Country code (ISO 2 letters)</Text><TextInput accessibilityLabel="Country code" style={field} value={country} maxLength={2} autoCapitalize="characters" onChangeText={v=>setCountry(v.toUpperCase())}/>{button(busy?'Submitting…':'Submit registration',()=>void register(),busy||!valid)}<Text style={muted}>A verified email is required. Approval does not enable payments.</Text>{feedback?.owner===user?.id&&<Text accessibilityLiveRegion="polite" style={muted}>{feedback?.text}</Text>}</View></>}
 </ScrollView></KeyboardAvoidingView></SafeAreaView>;
}
