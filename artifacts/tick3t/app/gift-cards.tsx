import React, { useState } from 'react';
import { View, Text, ScrollView, Pressable, TextInput, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useTheme } from '@/context/ThemeContext';

const designs = [{name:'Signature',color:'#3730A3'},{name:'Celebrate',color:'#9D174D'},{name:'Night out',color:'#115E59'}];
export default function GiftCardsScreen() {
  const {colors:C}=useTheme();
  const router=useRouter();
  const { section } = useLocalSearchParams<{ section?: string }>();
  const [tab,setTab]=useState(section === 'wallet' || section === 'redeem' ? section : 'gift');
  const [design,setDesign]=useState(0);
  const [scope,setScope]=useState('universal');
  const [amount,setAmount]=useState('25');
  const [recipient,setRecipient]=useState('');
  const [message,setMessage]=useState('');
  const [code,setCode]=useState('');
  const [review,setReview]=useState(false);
  const [walletView,setWalletView]=useState('received');
  const emailValid=/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient.trim());
  const valid=/^\d+(\.\d{1,2})?$/.test(amount)&&Number(amount)>0&&Number.isFinite(Number(amount));
  const field=[styles.field,{backgroundColor:C.background,borderColor:C.border,color:C.text}];
  const panel=[styles.panel,{backgroundColor:C.card,borderColor:C.border}];
  const label={color:C.text,fontWeight:'600' as const};
  const muted={color:C.textSecondary,lineHeight:21};
  const chip=(name:string,selected:boolean,onPress:()=>void)=><Pressable key={name} accessibilityRole="button" accessibilityState={{selected}} onPress={onPress} style={[styles.chip,{borderColor:selected?C.primary:C.border,backgroundColor:selected?C.primary+'18':C.card}]}><Text style={{color:selected?C.primary:C.text,fontWeight:'700'}}>{name}</Text></Pressable>;
  const disabledAction=(title:string)=><Pressable disabled accessibilityRole="button" accessibilityState={{disabled:true}} style={[styles.action,{backgroundColor:C.surface}]}><Text style={{color:C.textSecondary,fontWeight:'700'}}>{title}</Text></Pressable>;
  return <SafeAreaView style={{flex:1,backgroundColor:C.background}}>
    <KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==='ios'?'padding':undefined}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
      <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={()=>router.canGoBack()?router.back():router.replace('/(tabs)')} style={{alignSelf:'flex-start',padding:8}}><Ionicons name="arrow-back" size={24} color={C.text}/></Pressable>
      <Text style={{color:C.primary,fontWeight:'700',letterSpacing:2,fontSize:12}}>TICK3T GIFTING</Text>
      <Text style={[styles.title,{color:C.text}]}>Give an experience.</Text>
      <Text style={muted}>Personalise a digital gift card, manage your gifts or redeem a voucher.</Text>
      <View style={styles.row}>{chip('Send a gift',tab==='gift',()=>setTab('gift'))}{chip('My gift cards',tab==='wallet',()=>setTab('wallet'))}{chip('Redeem',tab==='redeem',()=>setTab('redeem'))}</View>
      {tab==='gift'&&<>
        <View style={[styles.preview,{backgroundColor:designs[design].color}]}>
          <View style={{flexDirection:'row',justifyContent:'space-between'}}><Text style={{color:'#fff',fontSize:25,fontWeight:'900'}}>Tick3t</Text><Ionicons name="gift-outline" size={30} color="#fff"/></View>
          <View><Text style={{color:'#fff'}}>{scope==='event'?'Event gift':scope==='organizer'?'Organizer gift card':'Digital gift card'} · Preview</Text><Text style={{color:'#fff',fontSize:38,fontWeight:'900'}}>{valid?'$'+Number(amount).toFixed(2):'—'}</Text><Text numberOfLines={2} style={{color:'#fff'}}>{recipient||'For someone special'}</Text></View>
        </View>
        <View style={styles.row}>{designs.map((d,i)=>chip(d.name,i===design,()=>setDesign(i)))}</View>
        <View style={panel}>
          <Text style={[styles.heading,{color:C.text}]}>Make it personal</Text>
          <Text style={label}>Gift type</Text>
          <View style={styles.row}>{[{id:'universal',name:'Tick3t gift card'},{id:'organizer',name:'Organizer gift card'},{id:'event',name:'Gift an event'}].map(t=>chip(t.name,scope===t.id,()=>setScope(t.id)))}</View>
          {scope!=='universal'&&<Text style={muted}>Eligible {scope==='event'?'events':'organizers'} cannot be loaded yet. No selection or purchase is available.</Text>}
          <Text style={label}>Amount (USD)</Text>
          <View style={styles.row}>{[10,25,50,100].map(n=>chip('$'+n,amount===String(n),()=>setAmount(String(n))))}</View>
          <TextInput accessibilityLabel="Amount in USD" keyboardType="decimal-pad" value={amount} onChangeText={setAmount} style={field}/>
          <Text style={label}>Recipient email</Text>
          <TextInput accessibilityLabel="Recipient email" keyboardType="email-address" autoCapitalize="none" autoCorrect={false} maxLength={254} value={recipient} onChangeText={setRecipient} style={field}/>
          <Text style={label}>Personal message (optional)</Text>
          <TextInput accessibilityLabel="Personal message" multiline maxLength={240} value={message} onChangeText={setMessage} style={[...field,{minHeight:90,textAlignVertical:'top'}]}/>
          <Text style={muted}>{message.length}/240</Text>
          <Pressable accessibilityRole="button" accessibilityState={{disabled:!valid||!emailValid||scope!=='universal'}} disabled={!valid||!emailValid||scope!=='universal'} onPress={()=>setReview(true)} style={[styles.action,{backgroundColor:valid&&emailValid&&scope==='universal'?C.primary:C.surface}]}><Text style={{color:valid&&emailValid&&scope==='universal'?'#fff':C.textSecondary,fontWeight:'700'}}>Review gift</Text></Pressable>
          {review&&valid&&emailValid&&scope==='universal'&&<View style={panel}><Text style={[styles.heading,{color:C.text}]}>Review your gift</Text><Text style={label}>Gift value: USD {Number(amount).toFixed(2)}</Text><Text style={label}>Design: {designs[design].name}</Text><Text style={label}>Recipient: {recipient.trim()}</Text>{!!message&&<Text style={muted}>{message}</Text>}<Text style={muted}>Final charges and payment methods require server confirmation.</Text>{disabledAction('Pay securely')}{chip('Close review',false,()=>setReview(false))}</View>}
          <Text style={muted}>Purchases are unavailable until secure gift card payments are connected. No payment will be taken.</Text>
        </View>
      </>}
      {tab==='wallet'&&<View style={panel}><Ionicons name="wallet-outline" size={32} color={C.primary}/><Text style={[styles.heading,{color:C.text}]}>Your gift card wallet</Text><View style={styles.row}>{[{id:'received',name:'Received'},{id:'sent',name:'Sent'},{id:'history',name:'Activity'}].map(v=>chip(v.name,walletView===v.id,()=>setWalletView(v.id)))}</View><View style={panel}><Text style={label}>{walletView==='received'?'Available balances':walletView==='sent'?'Gifts you have sent':'Transaction history'}</Text><Text style={muted}>Account records are unavailable. No balances or transactions have been estimated.</Text></View>{chip('Redeem a code',false,()=>setTab('redeem'))}</View>}
      {tab==='redeem'&&<View style={panel}><Text style={[styles.heading,{color:C.text}]}>Redeem a gift card or voucher</Text><Text style={label}>Your code</Text><TextInput accessibilityLabel="Voucher code" autoCapitalize="characters" autoCorrect={false} maxLength={128} value={code} onChangeText={setCode} style={field}/><Text style={muted}>Enter the code exactly as supplied. Gift cards and promotional vouchers may have different eligibility rules.</Text>{disabledAction('Redeem code')}<Text style={muted}>Redemption is unavailable until secure code verification is connected.</Text></View>}
      <Text style={muted}>Gift balances and redemption must be verified by Tick3t.</Text>
    </ScrollView></KeyboardAvoidingView>
  </SafeAreaView>;
}
const styles=StyleSheet.create({content:{padding:20,gap:16,paddingBottom:40},title:{fontSize:34,fontWeight:'900',letterSpacing:-1},heading:{fontSize:21,fontWeight:'800'},row:{flexDirection:'row',flexWrap:'wrap',gap:8},chip:{borderWidth:1,borderRadius:12,paddingHorizontal:13,paddingVertical:12},preview:{borderRadius:24,padding:24,minHeight:210,justifyContent:'space-between',gap:30},panel:{borderWidth:1,borderRadius:20,padding:18,gap:12},field:{borderWidth:1,borderRadius:12,padding:12,minHeight:48,fontSize:16},action:{padding:16,borderRadius:12,alignItems:'center'}});
