import { Block, Bone, RowBones } from "@/ui/skeleton";

/** One payment to type in. */
export const PaymentFormBones = () => (
  <div className="space-y-4">
    <div>
      <div className="hidden gap-2.5 border-b border-line pb-2 text-[14px] font-semibold text-muted lg:grid lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,0.85fr)_minmax(0,1.05fr)_minmax(0,1.15fr)_36px]"><span>From</span><span>Amount</span><span>Method</span><span>Date</span><span>Note</span><span /></div>
      <div className="grid grid-cols-2 gap-2 max-lg:rounded-[18px] max-lg:bg-soft max-lg:p-3 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,0.85fr)_minmax(0,1.05fr)_minmax(0,1.15fr)_36px] lg:gap-2.5 lg:border-b lg:border-line lg:py-2.5">
        {[0, 1, 2, 3, 4].map((i) => <Block key={i} className={`h-[52px] rounded-xl bg-white! lg:bg-soft! ${i === 0 ? "max-lg:col-span-2" : ""}`} />)}
      </div>
    </div>
    <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
      <span className="btn btn-main min-h-[58px] bg-soft2! text-muted! max-md:w-full">Save payment</span>
      <p className="hint basis-full text-[15px] max-md:hidden">In the amount box, press C for cash, U for UPI, B for bank, Q for cheque. Enter goes to the next box.</p>
    </div>
  </div>
);
export const PaymentBones = () => (
  <>
    <PaymentFormBones />
    <div className="mt-3"><div className="flex flex-wrap items-center justify-between gap-x-3"><p className="flex min-h-11 items-center text-xl max-md:w-full"><Bone w={160} /></p><span className="flex gap-2"><Block className="h-12 w-[142px] rounded-xl bg-soft!" /><Block className="h-12 w-[71px] rounded-xl" /></span></div><p className="hint mt-1 mb-2"><Bone w={180} /></p><RowBones n={5} /></div>
  </>
);
