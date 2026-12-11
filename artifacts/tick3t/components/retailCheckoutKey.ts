import AsyncStorage from '@react-native-async-storage/async-storage';
// One unresolved checkout per account and product flow. Store only the opaque key, not recipient details.
export async function durableCheckoutKey(userId:string,scope:string){
 const slot='tick3t:retail-checkout:'+encodeURIComponent(userId)+':'+encodeURIComponent(scope);
 const prior=await AsyncStorage.getItem(slot);
 if(prior&&/^[a-zA-Z0-9_-]{16,128}$/.test(prior))return prior;
 const key=Date.now().toString(36)+'_'+Math.random().toString(36).slice(2)+'_'+Math.random().toString(36).slice(2);
 await AsyncStorage.setItem(slot,key);
 return key;
}
export async function clearCheckoutKey(userId:string,scope:string){
 const slot='tick3t:retail-checkout:'+encodeURIComponent(userId)+':'+encodeURIComponent(scope);
 await AsyncStorage.removeItem(slot);
}
