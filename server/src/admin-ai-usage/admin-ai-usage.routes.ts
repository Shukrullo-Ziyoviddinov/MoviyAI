import {Router} from 'express';
import {readAdminSession} from '../services/adminAccess.service.js';
import {asyncHandler} from '../utils/asyncHandler.js';
import {adminAIUsageService} from './admin-ai-usage.service.js';
const router=Router();
router.use((req,res,next)=>{
 const token=req.header('authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1];
 if(!token||!readAdminSession(token)){res.status(401).json({ok:false,error:'Admin hisobiga qayta kiring.'});return;}
 next();
});
router.get('/',asyncHandler(async(_req,res)=>{
 res.set('Cache-Control','no-store').json({ok:true,data:await adminAIUsageService()});
}));
router.get('/movies/:id',asyncHandler(async(req,res)=>{
 res.set('Cache-Control','no-store').json({ok:true,data:await adminAIUsageService(req.params.id)});
}));
export default router;
