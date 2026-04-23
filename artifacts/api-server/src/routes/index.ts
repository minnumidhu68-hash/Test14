import { Router, type IRouter } from "express";
import healthRouter from "./health";
import wingoRouter from "./wingo";

const router: IRouter = Router();

router.use(healthRouter);
router.use(wingoRouter);

export default router;
