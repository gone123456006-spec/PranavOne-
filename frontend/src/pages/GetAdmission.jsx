import { useNavigate } from 'react-router-dom'
import AdmissionForm from '../components/AdmissionForm.jsx'
import SEOHead from '../components/SEOHead.jsx'
import '../App.css'
import './GetAdmission.css'

export default function GetAdmission() {
  const navigate = useNavigate()

  function handleClose() {
    const idx = window.history.state?.idx
    if (typeof idx === 'number' && idx > 0) {
      navigate(-1)
      return
    }
    navigate('/')
  }

  return (
    <div className="popup-overlay join-form-overlay get-admission-page" role="presentation">
      <SEOHead
        title="Admission Form — TallyPrime & Computer Course | Pranav One Institute Patna"
        description="Complete your admission to the #1 TallyPrime & Computer Course at Pranav One Institute, 206 Verma Center, Boring Road Chauraha, Patna. 3-month program with 100% placement support."
        canonical="https://pranavone.in/get-admission"
      />
      <div
        className="join-form-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="admission-form-title"
      >
        <button
          type="button"
          className="join-form-close"
          aria-label="Close form"
          onClick={handleClose}
        >
          ×
        </button>
        <AdmissionForm variant="page" onClose={handleClose} />
      </div>
    </div>
  )
}
