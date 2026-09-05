import { motion } from 'framer-motion';
import { VideoText, SafeFrame, SceneLayout } from '@/lib/video';

export function Scene4() {
  return (
    <div className="relative w-full h-full overflow-hidden flex flex-col items-center justify-center z-10">
      
      {/* Burst circles background effect */}
      <motion.div
        className="absolute w-[200vw] h-[200vw] rounded-full border-[10vmin] border-white/10"
        initial={{ scale: 0, opacity: 1 }}
        animate={{ scale: 1, opacity: 0 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 1.5, ease: "easeOut" }}
      />
      
      <SafeFrame>
        <SceneLayout layout="center">
          <div className="flex flex-col items-center justify-center gap-[6vmin] z-10 w-full text-center">
            
            {/* The Ticket Logo (Checkmark) */}
            <motion.div
              className="w-[40vmin] h-[40vmin] rounded-[2rem] bg-white p-[4vmin] shadow-2xl"
              initial={{ scale: 0, rotate: -45 }}
              animate={{ scale: 1, rotate: 0 }}
              exit={{ scale: 0, rotate: 45 }}
              transition={{ type: "spring", stiffness: 150, damping: 15, delay: 0.2 }}
            >
              <img 
                src={`${import.meta.env.BASE_URL}images/ticket-logo.png`}
                alt="Tick3t Verified"
                className="w-full h-full object-contain"
              />
            </motion.div>

            {/* CTA Text */}
            <motion.div
              initial={{ opacity: 0, y: 30 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -30 }}
              transition={{ duration: 0.6, delay: 0.8 }}
              className="flex flex-col gap-[2vmin] items-center"
            >
              <VideoText 
                scale="display"
                as="h2"
                className="font-display font-black text-white uppercase tracking-tighter"
              >
                GET THE APP
              </VideoText>
              
              <VideoText 
                scale="body"
                as="p"
                className="font-body font-medium text-white/80 tracking-wide uppercase"
              >
                Available Now
              </VideoText>
            </motion.div>

            {/* Wordmark logo at the bottom */}
            <motion.div
              className="absolute bottom-[10vmin] w-[45vmin] h-[12vmin]"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, scale: 0.8 }}
              transition={{ duration: 1, delay: 1.2 }}
            >
              <img 
                src={`${import.meta.env.BASE_URL}images/tick3t-wordmark.png`}
                alt="Tick3t"
                className="w-full h-full object-contain brightness-0 invert"
              />
            </motion.div>

          </div>
        </SceneLayout>
      </SafeFrame>
    </div>
  );
}
